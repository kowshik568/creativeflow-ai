import { useEffect, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Pause, Square } from 'lucide-react';
import type {
  AgentActivityItem,
  AgentOperationItem,
  AgentPendingInput,
  AgentPhase,
  AgentPlanSnapshot,
  AgentStatus,
  GenerationMode,
} from '../../types/agent';
import { deriveActivityStage, formatDurationSeconds } from '../../lib/agentUtils';

interface AgentActivityProps {
  status?: AgentStatus;
  phase?: AgentPhase;
  mode?: GenerationMode;
  activities?: AgentActivityItem[];
  operations?: AgentOperationItem[];
  plans?: AgentPlanSnapshot[];
  pendingInputs?: AgentPendingInput[];
  startedAt?: number;
  isActive: boolean;
  onCancel?: () => void;
}

const STAGE_STEPS = [
  'Brief',
  'Clarify',
  'Plan',
  'Assets',
  'Generate',
  'Review',
  'Complete',
];

export function AgentActivity({
  status,
  phase,
  mode,
  activities = [],
  operations = [],
  plans = [],
  pendingInputs = [],
  startedAt,
  isActive,
  onCancel,
}: AgentActivityProps) {
  const [elapsedMs, setElapsedMs] = useState(0);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (!isActive || !startedAt) return;
    setElapsedMs(Math.max(0, Date.now() - startedAt));
    const timer = window.setInterval(() => {
      setElapsedMs(Math.max(0, Date.now() - startedAt));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isActive, startedAt]);

  const stage = deriveActivityStage(
    {
      status,
      phase,
      activities,
      operations,
      plans,
      pending_inputs: pendingInputs,
    },
    mode,
  );

  const hasTraceDetails = activities.length > 0 || operations.length > 0;
  const isWaitingForInput = phase === 'waiting_for_input';
  const isPausedOrRecovering =
    !isActive &&
    !isWaitingForInput &&
    (status === 'queued' || status === 'in_progress');
  const isFinishedComplete =
    !isActive && !isWaitingForInput && !isPausedOrRecovering;

  return (
    <div
      className="overflow-hidden rounded-xl border border-[#1E273B] bg-[#0D111C] p-4 shadow-[0_0_24px_rgba(108,141,255,0.05)]"
      aria-live="polite"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          {/* Subtle orbital motion indicator while running */}
          <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center">
            {isActive ? (
              <svg
                viewBox="0 0 28 28"
                fill="none"
                aria-hidden="true"
                className="h-6 w-6 animate-orbit-active"
              >
                <circle
                  cx="14"
                  cy="14"
                  r="11"
                  stroke="#1E273B"
                  strokeWidth="1.5"
                />
                <path
                  d="M14 3A11 11 0 0 1 24.5 11"
                  stroke="#6C8DFF"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                />
                <circle cx="14" cy="3" r="1.8" fill="#7AA2FF" />
                <circle cx="14" cy="14" r="2" fill="#9B85FF" fillOpacity="0.85" />
              </svg>
            ) : isFinishedComplete ? (
              <div className="flex h-5 w-5 items-center justify-center rounded-full border border-[#5CC99A]/35 bg-[#5CC99A]/10">
                <Check className="h-3 w-3 text-[#5CC99A]" />
              </div>
            ) : (
              <div className="flex h-5 w-5 items-center justify-center rounded-full border border-[#E5B567]/35 bg-[#E5B567]/10">
                <Pause className="h-3 w-3 text-[#E5B567]" />
              </div>
            )}
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <p className="text-sm font-medium text-[#F4F6FA]">
                {stage.label}
              </p>
              {isActive && startedAt ? (
                <span className="font-mono text-xs tabular-nums text-[#8E98AC]">
                  {formatDurationSeconds(elapsedMs)}
                </span>
              ) : null}
            </div>
            {stage.detail ? (
              <p className="mt-0.5 truncate text-xs text-[#8E98AC]">
                {stage.detail}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {hasTraceDetails && (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              aria-expanded={expanded}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#8E98AC] hover:bg-[#171D2C] hover:text-[#F4F6FA] transition-colors whitespace-nowrap"
            >
              {expanded ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
              Trace
            </button>
          )}
          {isActive && onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#242F46] bg-[#141A29] px-2.5 py-1 text-xs font-medium text-[#F4F6FA] hover:border-[#3A4A6B] hover:bg-[#1A2236] transition-colors whitespace-nowrap"
            >
              <Square className="h-3 w-3 fill-current" />
              Stop
            </button>
          )}
        </div>
      </div>

      {/* Indeterminate orbital rail (never invents percentages) */}
      {isActive && (
        <div className="mt-3.5 h-[2px] w-full overflow-hidden rounded-full bg-[#171D2C]">
          <div className="animate-activity-rail h-full w-2/5 rounded-full bg-gradient-to-r from-transparent via-[#6C8DFF] to-[#9B85FF]" />
        </div>
      )}

      {/* Stage progression derived strictly from observed SDK phase */}
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#8E98AC]">
        {STAGE_STEPS.map((label, idx) => {
          const isCurrent =
            idx === stage.stepIndex && !isFinishedComplete;
          const isDone = idx < stage.stepIndex || isFinishedComplete;
          return (
            <span
              key={label}
              className={
                isCurrent
                  ? isActive
                    ? 'font-medium text-[#7AA2FF]'
                    : 'font-medium text-[#E5B567]'
                  : isDone
                    ? 'text-[#5CC99A]/90'
                    : 'text-[#545E73]'
              }
            >
              <span className="font-mono tabular-nums">{idx + 1}.</span> {label}
            </span>
          );
        })}
      </div>

      {/* Expandable real SDK operations & activities */}
      {expanded && hasTraceDetails && (
        <div className="mt-3.5 space-y-2 border-t border-[#1D2433] pt-3">
          {operations.map((op) => (
            <div
              key={op.id}
              className="flex items-center justify-between gap-2 text-xs"
            >
              <span className="truncate text-[#DCE2EE]">{op.name}</span>
              <span className="font-mono text-[11px] text-[#8E98AC] shrink-0">
                {op.status}
              </span>
            </div>
          ))}
          {activities.map((act) => (
            <div
              key={act.id}
              className="flex items-center justify-between gap-2 text-xs"
            >
              <span className="truncate text-[#8E98AC]">{act.label}</span>
              <span className="font-mono text-[11px] tabular-nums text-[#697389] shrink-0">
                {typeof act.duration_ms === 'number'
                  ? `${(act.duration_ms / 1000).toFixed(1)}s`
                  : act.status}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
