import { BOOT_STAGES, type BootStage } from '../game/bootStages.ts';
import { clearPendingTravel, readPendingTravel } from '../game/regionTransition.ts';
import { getLevelById, resolveSelectedLevel, returnToRegionAndReload } from '../world/LevelCatalog.ts';
import { generateLevelRoadGraph } from '../world/LevelRouteGenerator.ts';
import { APP_VERSION } from '../version.ts';
import './expeditionBoot.css';

const formatM = (metres: number) => Math.round(metres).toLocaleString('en-US') + ' m';

// Compute the active route's real elevation profile once at module load
// (matches the level GameController builds at boot).
const activeLevel = resolveSelectedLevel();
const graph = generateLevelRoadGraph(activeLevel);
const legs = graph.segments.filter((s) => !s.isAlternateRoute);
const totalM = Math.max(1, legs.reduce((sum, s) => sum + s.lengthM, 0));
const nodes = [legs[0].fromNodeId, ...legs.map((s) => s.toNodeId)]
  .map((id) => graph.nodes.find((n) => n.id === id))
  .filter((n): n is NonNullable<typeof n> => Boolean(n));
const altitudes = nodes.map((n) => n.elevationM);
const low = Math.min(...altitudes);
const high = Math.max(...altitudes);
let chainage = 0;
const profile = nodes.map((n, i) => {
  if (i > 0) chainage += legs[i - 1].lengthM;
  return [
    8 + 584 * (chainage / totalM),
    111 - 96 * ((n.elevationM - low) / Math.max(1, high - low)),
  ] as const;
});
const line = profile.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');

export function ExpeditionBoot({ stage, error }: { stage: BootStage; error: string | null }) {
  const index = BOOT_STAGES.findIndex((s) => s.id === stage);
  const step = BOOT_STAGES[Math.max(0, index)];
  const pending = error !== null ? readPendingTravel() : null;
  const returnTo = pending?.to === activeLevel.id ? getLevelById(pending.from) : null;
  const headingPrimary = activeLevel.id === 'himalayan-pass' ? 'Himalayan' : activeLevel.name;
  return (
    <main className="dr-expedition-boot" data-testid={error !== null ? 'init-error-screen' : 'loading-screen'}>
      <svg className="dr-expedition-ridge" viewBox="0 0 1200 300" preserveAspectRatio="none" aria-hidden="true">
        <path className="far" d="M0 220L150 90L260 170L420 40L560 160L720 70L880 180L1040 60L1200 170V300H0Z" />
        <path className="near" d="M0 270L190 180L330 240L520 150L700 250L900 170L1060 240L1200 200V300H0Z" />
      </svg>
      <div className="dr-expedition-sheet">
        <p className="dr-expedition-kicker">
          DEADLY ROADS <span>/ FIELD OPERATIONS · {APP_VERSION}</span>
        </p>
        <h1>
          {headingPrimary}
          <br />
          <em>dispatch</em>
        </h1>
        <p className="dr-expedition-region">
          {graph.name} <span>· {(graph.totalMainLengthM / 1000).toFixed(1)} km</span>
        </p>
        <figure className="dr-expedition-profile" aria-label="Main route elevation profile">
          <figcaption>
            ROUTE PROFILE{' '}
            <span>
              {formatM(nodes[0].elevationM)} → {formatM(nodes[nodes.length - 1].elevationM)}
            </span>
          </figcaption>
          <svg viewBox="0 0 600 126" aria-hidden="true" focusable="false">
            <polygon points={'8,124 ' + line + ' 592,124'} fill="currentColor" opacity=".10" />
            <polyline points={line} stroke="currentColor" strokeWidth="2" fill="none" />
            {profile.map(([x, y], i) => (
              <circle key={nodes[i].id} cx={x} cy={y} r="4" fill="currentColor" />
            ))}
          </svg>
          <div className="dr-expedition-ends">
            <span>{nodes[0].name}</span>
            <span>{nodes[nodes.length - 1].name}</span>
          </div>
        </figure>
        {error !== null ? (
          <div role="alert" className="dr-expedition-failure">
            <strong>Couldn’t start the expedition: {step.label.toLowerCase()}</strong>
            <p>{error}</p>
            <button type="button" className="dr-btn" onClick={() => window.location.reload()}>
              Retry startup
            </button>
            {returnTo && (
              <button
                type="button"
                className="dr-btn"
                data-testid="boot-return-region"
                onClick={() => {
                  clearPendingTravel();
                  returnToRegionAndReload(returnTo.id);
                }}
              >
                Return to {returnTo.name}
              </button>
            )}
          </div>
        ) : (
          <>
            <ol className="dr-expedition-stages" aria-label="Startup stages">
              {BOOT_STAGES.map((s, i) => (
                <li
                  key={s.id}
                  aria-current={i === index ? 'step' : undefined}
                  data-state={i < index ? 'complete' : i === index ? 'active' : 'waiting'}
                >
                  {s.label}
                </li>
              ))}
            </ol>
            <p className="dr-expedition-activity" role="status" aria-live="polite">
              {step.activity}…
            </p>
          </>
        )}
      </div>
    </main>
  );
}
