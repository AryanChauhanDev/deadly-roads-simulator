import React, { useEffect, useRef, useState } from 'react';
import { playUiSound } from '../audio/UiAudioSystem.ts';
import {
  formatActionPrimaryKey,
  getActionDefinition,
  loadKeyBindings,
  type KeyBindingMap,
  type RegisteredActionId,
} from '../engine/InputActionRegistry.ts';
import { SUPPORTED_LANGUAGES, t, useAppLanguage, type AppLanguage } from './i18n.ts';
import {
  IconDoors,
  IconHazard,
  IconParkBrake,
  IconSteeringWheel,
} from './Icons.tsx';
import { useModalFocusTrap } from './useModalFocusTrap.ts';
import './m13Overlays.css';

export interface TutorialModalProps {
  isOpen: boolean;
  language?: AppLanguage;
  onLanguageChange?: (lang: AppLanguage) => void;
  onClose: () => void;
}

const TOTAL_STEPS = 4;

const FEATURED_KEYBIND_ACTIONS: readonly RegisteredActionId[] = [
  'throttle',
  'brake',
  'steer_left',
  'steer_right',
  'toggle_handbrake',
  'toggle_retarder',
  'toggle_low_range',
  'toggle_diff_lock',
  'toggle_awd',
  'horn',
  'toggle_doors',
  'cycle_camera',
] as const;

export const TutorialModal: React.FC<TutorialModalProps> = ({
  isOpen,
  language,
  onLanguageChange,
  onClose,
}) => {
  const [lang, setLang] = useAppLanguage(language);
  const modalRef = useRef<HTMLDivElement | null>(null);
  const [stepIdx, setStepIdx] = useState<number>(0);
  const [bindings, setBindings] = useState<KeyBindingMap>(() => loadKeyBindings());

  useModalFocusTrap(isOpen, modalRef);

  useEffect(() => {
    if (!isOpen) return;
    setStepIdx(0);
    setBindings(loadKeyBindings());
    const onBindingsChanged = () => setBindings(loadKeyBindings());
    window.addEventListener('dr-keybindings-changed', onBindingsChanged);
    return () => window.removeEventListener('dr-keybindings-changed', onBindingsChanged);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        playUiSound('back');
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSelectLanguage = (nextLang: AppLanguage) => {
    setLang(nextLang);
    onLanguageChange?.(nextLang);
    playUiSound('click');
  };

  const stepHeaders = [
    t('tutorial.step1Title', lang),
    t('tutorial.step2Title', lang),
    t('tutorial.step3Title', lang),
    t('tutorial.step4Title', lang),
  ];

  const renderStepIcon = (idx: number) => {
    if (idx === 0) return <IconHazard size={20} />;
    if (idx === 1) return <IconParkBrake size={20} />;
    if (idx === 2) return <IconDoors size={20} />;
    return <IconSteeringWheel size={20} />;
  };

  return (
    <div
      className="dr-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tutorial-modal-title"
      data-testid="tutorial-modal"
    >
      <div className="dr-m13-modal dr-m13-modal-narrow" ref={modalRef}>
        <div className="dr-modal-header">
          <div className="dr-m13-header-left">
            <span className="dr-m13-header-icon" aria-hidden="true">
              {renderStepIcon(stepIdx)}
            </span>
            <div>
              <h2 id="tutorial-modal-title" className="dr-modal-title">
                {t('tutorial.title', lang)}
              </h2>
              <div className="dr-settings-subtitle">
                {t('tutorial.stepCounter', lang, { current: stepIdx + 1, total: TOTAL_STEPS })} ·{' '}
                {t('tutorial.subtitle', lang)}
              </div>
            </div>
          </div>

          <div className="dr-m13-header-actions">
            <div className="dr-tut-lang-switch" role="group" aria-label={t('menu.language', lang)}>
              {SUPPORTED_LANGUAGES.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`dr-btn dr-btn-sm ${lang === opt.id ? 'dr-btn-primary' : ''}`}
                  data-testid={`tutorial-lang-${opt.id}`}
                  aria-pressed={lang === opt.id}
                  onClick={() => handleSelectLanguage(opt.id)}
                >
                  {opt.nativeLabel}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="dr-btn dr-btn-sm"
              data-testid="tutorial-close"
              onClick={() => {
                playUiSound('back');
                onClose();
              }}
            >
              {t('menu.close', lang)}
            </button>
          </div>
        </div>

        <div className="dr-tut-steps-bar" role="tablist" aria-label={t('tutorial.title', lang)}>
          {stepHeaders.map((title, idx) => (
            <button
              key={idx}
              type="button"
              role="tab"
              aria-selected={stepIdx === idx}
              data-testid={`tutorial-step-tab-${idx}`}
              className={`dr-tut-step-tab ${stepIdx === idx ? 'is-active' : ''}`}
              onClick={() => {
                setStepIdx(idx);
                playUiSound('click');
              }}
            >
              <span className="dr-tut-step-num">{idx + 1}</span>
              <span>{title}</span>
            </button>
          ))}
        </div>

        <div className="dr-modal-body">
          {stepIdx === 0 && (
            <section className="dr-tut-card" data-testid="tutorial-step-0">
              <div className="dr-tut-card-head">
                <div>
                  <h3 className="dr-tut-card-title">{t('tutorial.step1Title', lang)}</h3>
                  <p className="dr-tut-card-lead">{t('tutorial.step1Lead', lang)}</p>
                </div>
              </div>
              <ul className="dr-tut-list">
                <li>{t('tutorial.step1Point1', lang)}</li>
                <li>{t('tutorial.step1Point2', lang)}</li>
                <li>{t('tutorial.step1Point3', lang)}</li>
              </ul>
            </section>
          )}

          {stepIdx === 1 && (
            <section className="dr-tut-card" data-testid="tutorial-step-1">
              <div className="dr-tut-card-head">
                <div>
                  <h3 className="dr-tut-card-title">{t('tutorial.step2Title', lang)}</h3>
                  <p className="dr-tut-card-lead">{t('tutorial.step2Lead', lang)}</p>
                </div>
              </div>
              <ul className="dr-tut-list">
                <li>{t('tutorial.step2Point1', lang)}</li>
                <li>{t('tutorial.step2Point2', lang)}</li>
                <li>{t('tutorial.step2Point3', lang)}</li>
              </ul>
            </section>
          )}

          {stepIdx === 2 && (
            <section className="dr-tut-card" data-testid="tutorial-step-2">
              <div className="dr-tut-card-head">
                <div>
                  <h3 className="dr-tut-card-title">{t('tutorial.step3Title', lang)}</h3>
                  <p className="dr-tut-card-lead">{t('tutorial.step3Lead', lang)}</p>
                </div>
              </div>
              <ul className="dr-tut-list">
                <li>{t('tutorial.step3Point1', lang)}</li>
                <li>{t('tutorial.step3Point2', lang)}</li>
                <li>{t('tutorial.step3Point3', lang)}</li>
              </ul>
            </section>
          )}

          {stepIdx === 3 && (
            <section className="dr-tut-card" data-testid="tutorial-step-3">
              <div className="dr-tut-card-head">
                <div>
                  <h3 className="dr-tut-card-title">{t('tutorial.step4Title', lang)}</h3>
                  <p className="dr-tut-card-lead">{t('tutorial.step4Lead', lang)}</p>
                </div>
              </div>
              <div className="dr-tle-section-title">{t('tutorial.liveKeymap', lang)}</div>
              <div className="dr-tut-bindings-grid" data-testid="tutorial-live-bindings">
                {FEATURED_KEYBIND_ACTIONS.map((actionId) => {
                  const def = getActionDefinition(actionId);
                  if (!def) return null;
                  const keyLabel = formatActionPrimaryKey(bindings, actionId);
                  return (
                    <div
                      key={actionId}
                      className="dr-tut-binding-row"
                      data-testid={`tutorial-bind-${actionId}`}
                    >
                      <span>{def.label}</span>
                      <kbd className="dr-tut-kbd">{keyLabel}</kbd>
                    </div>
                  );
                })}
              </div>
              <div className="dr-tut-mobile-callout">{t('tutorial.mobileNote', lang)}</div>
            </section>
          )}
        </div>

        <div className="dr-modal-footer">
          <button
            type="button"
            className="dr-btn"
            data-testid="tutorial-prev"
            disabled={stepIdx === 0}
            onClick={() => {
              setStepIdx((s) => Math.max(0, s - 1));
              playUiSound('click');
            }}
          >
            {t('tutorial.prev', lang)}
          </button>
          {stepIdx < TOTAL_STEPS - 1 ? (
            <button
              type="button"
              className="dr-btn dr-btn-primary"
              data-testid="tutorial-next"
              onClick={() => {
                setStepIdx((s) => Math.min(TOTAL_STEPS - 1, s + 1));
                playUiSound('click');
              }}
            >
              {t('tutorial.next', lang)}
            </button>
          ) : (
            <button
              type="button"
              className="dr-btn dr-btn-primary"
              data-testid="tutorial-finish"
              onClick={() => {
                playUiSound('confirm');
                onClose();
              }}
            >
              {t('tutorial.finish', lang)}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
