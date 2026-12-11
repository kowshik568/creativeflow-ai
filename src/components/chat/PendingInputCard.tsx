import { useState } from 'react';
import { Check, HelpCircle, ShieldCheck, X } from 'lucide-react';
import type {
  AgentAnswerPayload,
  AgentApprovalInput,
  AgentClarificationInput,
  AgentPendingInput,
} from '../../types/agent';

interface PendingInputCardProps {
  input: AgentPendingInput;
  disabled?: boolean;
  onSubmitAnswer: (inputRequestId: string, answer: AgentAnswerPayload) => void;
}

export function PendingInputCard({
  input,
  disabled = false,
  onSubmitAnswer,
}: PendingInputCardProps) {
  if (input.kind === 'approval') {
    return (
      <ApprovalCard
        input={input}
        disabled={disabled}
        onSubmitAnswer={onSubmitAnswer}
      />
    );
  }

  return (
    <ClarificationCard
      input={input}
      disabled={disabled}
      onSubmitAnswer={onSubmitAnswer}
    />
  );
}

function ApprovalCard({
  input,
  disabled,
  onSubmitAnswer,
}: {
  input: AgentApprovalInput;
  disabled: boolean;
  onSubmitAnswer: (id: string, answer: AgentAnswerPayload) => void;
}) {
  return (
    <div className="rounded-xl border border-[#24304B] bg-[#0E1320] p-4 shadow-[0_0_24px_rgba(108,141,255,0.06)]">
      <div className="flex items-start gap-3">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#6C8DFF]" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-[#F4F6FA]">
            Approval required
          </p>
          <p className="mt-1 text-sm leading-relaxed text-[#8E98AC]">
            {input.prompt}
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            {input.accepted_answers.includes('approve') && (
              <button
                type="button"
                disabled={disabled}
                onClick={() =>
                  onSubmitAnswer(input.id, {
                    kind: 'approval',
                    decision: 'approve',
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#6C8DFF] px-3.5 py-2 text-xs font-semibold text-[#06070B] hover:bg-[#7FA0FF] transition-colors disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" />
                Approve and continue
              </button>
            )}
            {input.accepted_answers.includes('reject') && (
              <button
                type="button"
                disabled={disabled}
                onClick={() =>
                  onSubmitAnswer(input.id, {
                    kind: 'approval',
                    decision: 'reject',
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#1D2433] bg-[#141A29] px-3.5 py-2 text-xs font-medium text-[#F4F6FA] hover:border-[#324163] transition-colors disabled:opacity-50"
              >
                <X className="h-3.5 w-3.5" />
                Decline
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function ClarificationCard({
  input,
  disabled,
  onSubmitAnswer,
}: {
  input: AgentClarificationInput;
  disabled: boolean;
  onSubmitAnswer: (id: string, answer: AgentAnswerPayload) => void;
}) {
  const [selectedOptions, setSelectedOptions] = useState<
    Record<string, string[]>
  >({});
  const [customTexts, setCustomTexts] = useState<Record<string, string>>({});

  const toggleOption = (
    questionId: string,
    optionId: string,
    multiple: boolean,
  ) => {
    setSelectedOptions((prev) => {
      const current = prev[questionId] ?? [];
      if (multiple) {
        return {
          ...prev,
          [questionId]: current.includes(optionId)
            ? current.filter((id) => id !== optionId)
            : [...current, optionId],
        };
      }
      return {
        ...prev,
        [questionId]: current.includes(optionId) ? [] : [optionId],
      };
    });
  };

  const canSubmit = input.questions.every((q) => {
    const hasOpt = (selectedOptions[q.id]?.length ?? 0) > 0;
    const hasTxt = Boolean(customTexts[q.id]?.trim());
    return hasOpt || hasTxt;
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit || disabled) return;

    onSubmitAnswer(input.id, {
      kind: 'answers',
      answers: input.questions.map((q) => ({
        question_id: q.id,
        selected_option_ids: selectedOptions[q.id] ?? [],
        ...(customTexts[q.id]?.trim()
          ? { text: customTexts[q.id].trim() }
          : {}),
      })),
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-xl border border-[#24304B] bg-[#0E1320] p-4 shadow-[0_0_24px_rgba(108,141,255,0.06)]"
    >
      <div className="flex items-start gap-2.5">
        <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#6C8DFF]" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-[#F4F6FA]">
            Quick clarification
          </p>
          {input.prompt && (
            <p className="mt-0.5 text-xs leading-relaxed text-[#8E98AC]">
              {input.prompt}
            </p>
          )}
        </div>
      </div>

      <div className="mt-4 space-y-4">
        {input.questions.map((q) => {
          const picked = selectedOptions[q.id] ?? [];
          return (
            <div key={q.id} className="space-y-2">
              <p className="text-[13.5px] font-medium text-[#F4F6FA]">
                {q.text}
              </p>
              {q.options.length > 0 && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {q.options.map((opt) => {
                    const isSelected = picked.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={disabled}
                        onClick={() => toggleOption(q.id, opt.id, q.multiple)}
                        aria-pressed={isSelected}
                        className={`flex flex-col rounded-lg border px-3 py-2.5 text-left transition-colors ${
                          isSelected
                            ? 'border-[#6C8DFF] bg-[#6C8DFF]/12 text-[#F4F6FA]'
                            : 'border-[#1D2433] bg-[#131928] text-[#DCE2EE] hover:border-[#324163]'
                        }`}
                      >
                        <span className="text-xs font-medium">{opt.label}</span>
                        {opt.description && (
                          <span className="mt-0.5 text-[11px] text-[#8E98AC]">
                            {opt.description}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
              {q.allow_text && (
                <input
                  type="text"
                  value={customTexts[q.id] ?? ''}
                  onChange={(e) =>
                    setCustomTexts((prev) => ({
                      ...prev,
                      [q.id]: e.target.value,
                    }))
                  }
                  placeholder="Or specify custom creative direction..."
                  className="w-full rounded-lg border border-[#1D2433] bg-[#080B12] px-3 py-2 text-xs text-[#F4F6FA] placeholder-[#697389] focus:border-[#6C8DFF] focus:outline-none"
                />
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-4 flex justify-end">
        <button
          type="submit"
          disabled={!canSubmit || disabled}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#6C8DFF] px-4 py-2 text-xs font-semibold text-[#06070B] hover:bg-[#7FA0FF] transition-colors disabled:cursor-not-allowed disabled:opacity-40"
        >
          Continue generation
        </button>
      </div>
    </form>
  );
}
