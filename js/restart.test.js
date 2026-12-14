import { describe, it, expect } from "vitest";
import csapuntz from "./siteblock.js";

// Mirrors background.js processWindows(): processTab for each open tab, then
// drop tracked tabs that no longer exist.
function processWindows(sb, tabs) {
  for (const tab of tabs) sb.blockThisTabChange(tab.id, tab.url);
  sb.pruneTabs(tabs.map((t) => t.id));
}

describe("browser restart with stale tracked tab IDs", () => {
  it("does not accrue usage when no blocked tab is open after restart", () => {
    let now = 0;
    const newSb = () => {
      const sb = csapuntz.siteblock.newSiteBlock();
      sb.setTimeCallback(() => now);
      sb.updatePaths("blocked.com");
      sb.setAllowedUsage(5, 60); // 5 minutes every 60 minutes
      return sb;
    };

    // Session 1: tab 5 is on a blocked site; alarm persists state at t=30.
    const sb1 = newSb();
    sb1.blockThisTabChange(5, "http://blocked.com");
    now = 30;
    sb1.updateTimeUsed();
    const saved = JSON.parse(JSON.stringify(sb1.getState()));
    expect(saved.tabs).toEqual([5]);

    // Browser quits without onRemoved firing; restarts 1000s later.
    // Tab IDs are renumbered: only tab 1 (not blocked) exists.
    now = 1000;
    const sb2 = newSb();
    sb2.setState(saved);
    processWindows(sb2, [{ id: 1, url: "http://example.com" }]);

    // Minute alarm ticks for 20 minutes with no blocked site open.
    for (let i = 0; i < 20; i++) {
      now += 60;
      sb2.updateTimeUsed();
    }

    // Expect: still has credits, and no stale tracked tabs.
    expect(sb2.getState().tabs).toEqual([]);
    expect(sb2.getState().ut.time_used).toBeLessThan(60);
  });
});
