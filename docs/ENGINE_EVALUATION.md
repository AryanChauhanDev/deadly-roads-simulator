# Engine evaluation (desk study), 2026-12-25

**Status: no prototype comparison yet.** Nothing here is a benchmark between
engines. No Unreal, Unity, Blender or full Xcode is installed on the test
machine (Apple M3, 16 GB, 340 GB free). Web facts were collected by a research
agent (Claude Opus) and not re-checked one by one; "snippet" means only a search
extract was seen. Ratings in the table are judgements.

## Recommendation
Keep Babylon.js as the shipping game. Test Unreal 5.9 native on one slice before
any migration decision; Unity is the fallback. Do not plan on Unreal web or
Pixel Streaming as the main browser version. Better vehicle, terrain and
material art helps every option, so it comes first. No production migration
without the owner's written approval.

## Findings
| Topic | Finding | Source |
|---|---|---|
| UE 5.9 web | Experimental; mobile renderer; no Nanite, virtual shadow maps or hardware ray tracing; 4 GB heap; needs a code project and Chromium 133 or iOS 27 | [release notes](https://dev.epicgames.com/documentation/unreal-engine/unreal-engine-5-9-release-notes) |
| UE web packaging | Template .wasm about 140 MB, 26 MB with Brotli. Epic's pages disagree on whether a source build is needed | [guide](https://dev.epicgames.com/documentation/unreal-engine/packaging-your-project-for-webassembly) |
| UE on Mac | 16 GB minimum, 32 GB recommended; Nanite and virtual shadow maps beta on M2+ | [requirements](https://dev.epicgames.com/documentation/en-us/unreal-engine/macos-development-requirements-for-unreal-engine) |
| Toolchain risk | This Mac runs macOS 27. UE 5.8 game builds failed there; no UE 5.9 result found | [forum](https://forums.unrealengine.com/t/ue5-8-unable-to-build-game-on-macos-27/2746676) |
| Pixel Streaming | One GPU encoder session per viewer; hosting is billed per GPU hour | [reference](https://dev.epicgames.com/documentation/en-us/unreal-engine/unreal-engine-pixel-streaming-reference) |
| Unreal licence | 5 % above USD 1M lifetime gross per product (snippet) | [licence](https://www.unrealengine.com/license) |
| Unity | WebGL2 is the web default; Personal up to USD 200k, Pro about USD 2,310 a year (snippets) | [terms](https://unity.com/legal/editor-terms-of-service/software) |
| Babylon WebGPU | Complete with few exceptions | [status](https://doc.babylonjs.com/setup/support/webGPU/webGPUStatus) |
| Fab | Personal tier up to USD 100k a year; check each listing | [licences](https://dev.epicgames.com/documentation/en-us/fab/licenses-and-pricing-in-fab) |

Not verified: UE 5.9 install size and macOS 27 support, vehicle, landscape and
water support in UE web, console terms, Gaea, Houdini and Substance pricing.

## Existing prototype branches
By their own records, none was compiled or run in an engine: exporters and
import scripts passed offline checks only; `muse/native-59-first-drive` holds a
C++ coach pawn that was never compiled.

## Comparison (judgements)
| | Babylon WebGPU | UE5 native | UE web | Pixel Streaming | Unity |
|---|---|---|---|---|---|
| Visual ceiling | Medium; art is today's limit | Highest | Medium | As native | High native, medium web |
| Physics | Own 120 Hz model works | Chaos tuning, or port ours | Unproven | As native | Port ours |
| Browser | Best | None | Experimental | Yes, with latency | Supported |
| Mobile | Browser or wrapped | Native | Recent phones | Network-bound | Strongest |
| Cost | Hosting | Royalty | Royalty, hosting | GPU per viewer | Free, then seats |
| Code reuse | Full | Data, models, algorithms | As native | As native | As native |

## Gates (thresholds are proposals)
| Gate | Work | Pass when |
|---|---|---|
| 0 Baseline | 150 s drive, chase and cab, WebGL2 and WebGPU | p95 frame 16.7 ms or less, no hitch over 50 ms |
| 1 Art slice | One Blender truck and bus, 1 km cliff road, in Babylon | Owner prefers it side by side; Gate 0 budget holds |
| 2 Toolchain | With approval: UE 5.9 and Xcode, package an empty C++ project | It launches on macOS 27 |
| 3 Native slice | Same assets, road, weather, camera; drivable truck and bus | Clearly better in blind captures; p95 33 ms or less; stopping and grade within 10 % of web |
| 4 Decision | Owner reviews recordings and measurements | Written approval, web version kept |
| 5 Platforms | Mobile, desktop, console last | Measured on each real device |

Gates 1 and 2 need installs. Accounts and licence acceptance are the owner's to do.
