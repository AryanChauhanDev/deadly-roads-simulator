# Region Transition Specification

Rule: the game never moves the player to another region by itself. Travel starts only when the
player confirms it.

## When the decision opens

- A delivery or passenger contract is completed, or
- free roam comes within 25 m of the summit stop.

It opens once per arrival and is armed again after the vehicle is more than 60 m away. It waits
while another dialog, photo mode or the immobilised screen is open. The mission banner keeps a
"Next Region…" button, and picking a region in the menu opens the same confirmation.

## Choices

| Choice | Result |
| --- | --- |
| Continue to Next Region | Shows destination details, then asks for confirmation |
| Stay in Current Region, or Escape | Closes; driving continues in place |
| View Destination | Route, altitude, season, difficulty and loading notes, with Back |
| Return to World Map | Closes and opens the map |

The simulation does not advance while the dialog is open.

## Travel

1. The game is saved. If the save fails, travel stops and the dialog shows the reason.
2. The page loads the destination with `?level=<id>`. All regions are built on the device; there is no region download.
3. In a new region the vehicle starts at the depot, parked. An active contract keeps its own position.
4. If the destination fails to load, the boot screen offers "Return to" the previous region.

## Code

`src/game/regionTransition.ts` (rules, save, navigation), `src/ui/RegionTravelDialog.tsx` (dialog),
`src/App.tsx` (when to open), `src/ui/ExpeditionBoot.tsx` (load failure).

## Verification

| Case | Evidence |
| --- | --- |
| No automatic travel | Browser: dialog left open 12 s, region unchanged. Test: `regionTransition.test.ts` |
| Stay, View, Back, World Map, Escape | Browser and tests |
| Confirm goes to the right region and starts at the depot | Browser: Himalayan Pass to Border Checkpoint Pass, no console errors |
| Save failure blocks travel | Tests only |
| Destination load failure offers a return | Tests only |
| Decision after a completed contract | Tests only; the browser check used free roam |
| Phone width (375 px) | Browser emulation: no horizontal overflow. No physical phone used |
