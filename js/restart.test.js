import { describe, it, expect } from "vitest";
import csapuntz from "./siteblock.js";

const BLOCKED = "http://blocked.com";
const OK = "http://example.com";

// Simulates a clock shared by every SiteBlock created through it.
function newWorld({ allowed, period }) {
  const world = {
    now: 0,
    newSb() {
      const sb = csapuntz.siteblock.newSiteBlock();
      sb.setTimeCallback(() => world.now);
      sb.updatePaths("blocked.com");
      sb.setAllowedUsage(allowed, period);
      return sb;
    },
    // Simulate a browser restart: state round-trips through storage, tab IDs
    // are renumbered, and the clock advances.
    restart(sb, downtime) {
      const saved = JSON.parse(JSON.stringify(sb.getState()));
      world.now += downtime;
      const sb2 = world.newSb();
      sb2.setState(saved);
      return sb2;
    },
    // Minute alarm ticks (checkBlockedTabs -> updateTimeUsed).
    tick(sb, minutes) {
      for (let i = 0; i < minutes; i++) {
        world.now += 60;
        sb.updateTimeUsed();
      }
    },
  };
  return world;
}

describe("browser restart with stale tracked tab IDs", () => {
  it("does not accrue usage when no blocked tab is open after restart", () => {
    const w = newWorld({ allowed: 5, period: 60 });
    const sb1 = w.newSb();
    sb1.blockThisTabChange(5, BLOCKED);
    w.now = 30;
    sb1.updateTimeUsed();
    expect(sb1.getState().tabs).toEqual([5]);

    // Restart 1000s after the start of the session. Only tab 1 (not blocked).
    const sb2 = w.restart(sb1, 970);
    sb2.reconcileTabs([{ id: 1, url: OK }]);
    w.tick(sb2, 20);

    expect(sb2.getState().tabs).toEqual([]);
    expect(sb2.getState().ut.time_used).toBe(30);
    expect(sb2.getBlockedTabs()).toEqual([]); // credits remain
  });

  it("prunes every stale tab ID, not just the first", () => {
    const w = newWorld({ allowed: 5, period: 60 });
    const sb1 = w.newSb();
    for (const id of [5, 6, 7, 8]) sb1.blockThisTabChange(id, BLOCKED);
    w.now = 30;
    sb1.updateTimeUsed();
    expect(sb1.getState().tabs).toEqual([5, 6, 7, 8]);

    const sb2 = w.restart(sb1, 970);
    sb2.reconcileTabs([{ id: 1, url: OK }]);
    w.tick(sb2, 20);

    expect(sb2.getState().tabs).toEqual([]);
    expect(sb2.getState().ut.time_used).toBe(30);
  });

  it("prunes stale IDs but keeps a live blocked tab and its usage", () => {
    const w = newWorld({ allowed: 5, period: 60 });
    const sb1 = w.newSb();
    sb1.blockThisTabChange(5, BLOCKED);
    sb1.blockThisTabChange(6, BLOCKED);
    w.now = 30;
    sb1.updateTimeUsed();

    // After restart, only tab 9 is open and it is on a blocked site.
    const sb2 = w.restart(sb1, 970);
    // Credits remain, so the live blocked tab is allowed, not sent to block.
    expect(sb2.reconcileTabs([{ id: 9, url: BLOCKED }])).toEqual([]);

    expect(sb2.getState().tabs).toEqual([9]);
    // Tracking must not have been ended: usage keeps accruing for tab 9.
    expect(sb2.getState().ut.last_start).not.toBe(-1);

    w.tick(sb2, 10);
    // First tick discards the stale >120s gap; the next 9 ticks count 60s each.
    expect(sb2.getState().ut.time_used).toBe(30 + 9 * 60);
    expect(sb2.getBlockedTabs()).toEqual([9]); // credits exhausted
  });

  it("returns the tabs to block when credits are exhausted", () => {
    const w = newWorld({ allowed: 1, period: 60 });
    const sb1 = w.newSb();
    sb1.blockThisTabChange(5, BLOCKED);
    w.tick(sb1, 1);

    const sb2 = w.restart(sb1, 200);
    const toBlock = sb2.reconcileTabs([
      { id: 1, url: OK },
      { id: 9, url: BLOCKED },
      { id: 10, url: BLOCKED },
      { url: BLOCKED }, // no id: ignored
    ]);

    expect(toBlock).toEqual([9, 10]);
    expect(sb2.getState().tabs).toEqual([9, 10]);
  });

  it("prunes stale tabs even when credits are already exhausted", () => {
    const w = newWorld({ allowed: 1, period: 60 });
    const sb1 = w.newSb();
    sb1.blockThisTabChange(5, BLOCKED);
    w.tick(sb1, 1);
    expect(sb1.getBlockedTabs()).toEqual([5]); // credits exhausted

    // Downtime > 120s so the gap since the last tick is not charged as usage.
    const sb2 = w.restart(sb1, 200);
    sb2.reconcileTabs([{ id: 1, url: OK }]);

    expect(sb2.getState().tabs).toEqual([]);
    expect(sb2.getState().ut.time_used).toBe(60);
  });
});

describe("restart and credit reset timing", () => {
  it("does not treat browser downtime as use when pruning", () => {
    // 5 minutes every 10: credits reset after 300s without use.
    const w = newWorld({ allowed: 5, period: 10 });
    const sb1 = w.newSb();
    sb1.blockThisTabChange(5, BLOCKED);
    w.tick(sb1, 5); // last use ends at t=300, all 300s used
    expect(sb1.getBlockedTabs()).toEqual([5]); // exhausted

    // Browser closed for 200s (> 120s, < the 300s reset window), so the reset
    // is not yet due at restart. Pruning the stale tab must not move last_end
    // to the restart time.
    const sb2 = w.restart(sb1, 200); // t=500
    expect(sb2.reconcileTabs([{ id: 1, url: OK }])).toEqual([]);

    // Reset is due at t=600 (300s after the last use), not t=800.
    w.now = 700;
    expect(sb2.blockThisTabChange(9, BLOCKED)).toBe(false); // credits are back
  });
});
