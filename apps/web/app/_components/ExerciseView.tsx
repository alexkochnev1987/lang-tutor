"use client";

import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useAnswerInput } from "./exercise/useAnswerInput";
import { Button, Card, Row, Stack } from "@polski/ui";
import { exerciseLayout, ExerciseAnswerForm, ExerciseCard, ExerciseContent, ExerciseFeedback, ExerciseOptions, ExercisePrompt, ExercisePromptArea, ExerciseResultMark, ExerciseSlot } from "./exercise/ExerciseCard";
import { check, type CheckResult, type Exercise } from "@polski/engine";
import { usePronounce } from "@/lib/speech/usePronounce";
import { getCachedVocabulary } from "@/lib/content/curriculum";
import { useTranslations } from "next-intl";
import { resetExerciseResults, useAppState } from "@/lib/data/store";

export function SpeakIcon({
  text,
  size = "md",
  ariaLabel,
}: {
  text: string;
  size?: "sm" | "md" | "lg" | "compact";
  ariaLabel?: string;
}) {
  const { pronounce, message } = usePronounce();
  const cls = size === "compact" ? "size-11 text-lg" : size === "sm" ? "size-10 text-sm" : size === "lg" ? "size-16 text-2xl" : "size-12 text-xl";
  return (
    <button
      type="button"
      aria-label={ariaLabel ?? `Wymów ${text}`}
      title={message ?? undefined}
      onClick={() => pronounce(text)}
      className={`flex shrink-0 items-center justify-center rounded-pill bg-soft hover:bg-soft2 ${cls}`}
    >
      {message ? "🔇" : "🔊"}
    </button>
  );
}

/** Польский текст для кнопки повторного прослушивания задания. */
export function speakableTextOf(exercise: Exercise): string | undefined {
  if (exercise.kind === "collocation-guided" && exercise.mode === "choice") {
    return exercise.speakText ?? exercise.prompt;
  }
  if (exercise.kind === "listen-choice" && exercise.mode === "choice") return exercise.speakText;
  if (exercise.kind === "translate-production" && exercise.mode === "typed") return exercise.speakText;
  if (exercise.kind === "listen-write" && exercise.mode === "typed") {
    return exercise.speakText ?? exercise.accepted[0];
  }
  if (exercise.kind === "translate-production" && exercise.mode === "choice") {
    return exercise.answer;
  }
  if (exercise.kind === "spelling" && exercise.mode === "assemble") {
    return exercise.answer;
  }
  if (exercise.mode === "choice" && exercise.kind === "reading-choice")
    return undefined;
  if (exercise.kind === "sentence-write") return undefined;
  return exercise.prompt;
}

/** Польское слово для озвучивания после завершения ответа. */
function answerSpeakableText(exercise: Exercise): string | undefined {
  if (exercise.kind === "collocation-guided" && exercise.mode === "choice") {
    return exercise.speakText ?? exercise.answer;
  }
  if (!exercise.lexemeId) return undefined;
  if (exercise.kind === "listen-choice" && exercise.mode === "choice") return exercise.speakText;
  if (
    exercise.kind === "translate-recognition" ||
    exercise.kind === "false-friend-contrast"
  ) {
    return exercise.prompt;
  }
  if (exercise.mode === "typed")
    return exercise.speakText ?? exercise.accepted[0];
  return exercise.answer;
}

export function StudyActionBar({
  speakText,
  canAdvance,
  onNext,
  nextLabel,
  autoFocusOnAdvance = false,
}: {
  speakText?: string;
  canAdvance: boolean;
  onNext: () => void;
  nextLabel: string;
  autoFocusOnAdvance?: boolean;
}) {
  const nextButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (autoFocusOnAdvance && canAdvance) {
      nextButtonRef.current?.focus({ preventScroll: true });
    }
  }, [autoFocusOnAdvance, canAdvance]);

  return (
    <div className="study-action-bar sticky bottom-0 z-10 -mx-4 mt-3 border-t border-line bg-bg/95 px-4 pt-3 backdrop-blur-sm">
      <div className="mx-auto flex w-full max-w-(--container-exercise) items-center gap-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {speakText && (
          <SpeakIcon text={speakText} ariaLabel="Прослушать слово" />
        )}
        {canAdvance && (
          <Button
            ref={nextButtonRef}
            size="lg"
            className={speakText ? "min-w-0 flex-1" : "w-full"}
            onClick={onNext}
          >
            {nextLabel}
          </Button>
        )}
      </div>
    </div>
  );
}

const GAP_MARK = "␣␣␣";
const DEFAULT_ATTEMPTS = 3;

type InlineExercise = Extract<Exercise, { mode: "choice" | "typed" }>;
type ControlStatus = "empty" | "correct" | "wrong";

function baseFormOf(exercise: InlineExercise): string | undefined {
  return "baseForm" in exercise ? exercise.baseForm : undefined;
}

function hintForExercise(exercise: InlineExercise): string | undefined {
  const answer = "answer" in exercise ? exercise.answer : exercise.accepted[0];
  const firstLetter = answer?.trim().slice(0, 1);
  return firstLetter ? `Pierwsza litera odpowiedzi: ${firstLetter}` : undefined;
}

function keepInputVisible(element: HTMLElement): void {
  if (typeof window === "undefined") return;
  window.requestAnimationFrame(() => {
    if (document.activeElement !== element) return;
    const rect = element.getBoundingClientRect();
    const viewport = window.visualViewport;
    const top = viewport?.offsetTop ?? 0;
    const bottom = top + (viewport?.height ?? window.innerHeight);
    // Do not compete with native focus scrolling when the field is visible.
    if (rect.top >= top && rect.bottom <= bottom) return;
    element.scrollIntoView({ block: "nearest", behavior: "instant" });
  });
}

function letterIndexesForAnswer(letters: string[], answer: string): number[] {
  const used = new Set<number>();
  return [...answer].flatMap((letter) => {
    const index = letters.findIndex(
      (candidate, candidateIndex) =>
        candidate === letter && !used.has(candidateIndex),
    );
    if (index < 0) return [];
    used.add(index);
    return [index];
  });
}

function HintButton({ hint, compact, batch = false }: { hint: string; compact: boolean; batch?: boolean }) {
  const [visible, setVisible] = useState(false);
  return (
    <span className="relative shrink-0">
      <button
        type="button"
        aria-label="Pokaż podpowiedź"
        aria-expanded={visible}
        title="Pokaż podpowiedź"
        onPointerDown={(event) => event.preventDefault()}
        onClick={() => setVisible((current) => !current)}
        className={`flex items-center justify-center rounded-pill bg-soft2 text-xs font-semibold text-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${batch ? "size-11" : compact ? "size-9" : "size-12"}`}
      >
        ?
      </button>
      {visible && (
        <span
          role="status"
          className="pointer-events-none absolute right-0 top-full z-10 mt-1 w-max max-w-56 rounded-card border border-line bg-card px-2 py-1 text-xs font-normal text-muted shadow-card"
        >
          {hint}
        </span>
      )}
    </span>
  );
}

function InlineFormControl({
  baseForm,
  value,
  disabled,
  autoFocus,
  status,
  hint,
  compact = false,
  attemptsAllowed,
  wrongCount,
  result,
  onChange,
  onSubmit,
}: {
  baseForm: string;
  value: string;
  disabled: boolean;
  autoFocus?: boolean;
  status: ControlStatus;
  hint?: string;
  compact?: boolean;
  attemptsAllowed: number;
  wrongCount: number;
  result: CheckResult | null;
  onChange: (value: string) => void;
  onSubmit: (value: string) => void;
}) {
  const statusClass =
    status === "correct"
      ? "border-ok bg-ok-bg"
      : status === "wrong"
        ? "border-danger bg-danger-bg"
        : "border-line bg-soft";
  const [focused, setFocused] = useState(false);
  const answerInput = useAnswerInput(onSubmit, !disabled);
  const focusClass =
    status === "empty" ? "focus-within:border-muted focus-within:bg-card" : "";
  const textClass =
    "text-ink placeholder:text-muted selection:bg-line selection:text-ink";
  const stateLabel =
    status === "correct"
      ? ", odpowiedź poprawna"
      : status === "wrong"
        ? ", odpowiedź niepoprawna"
        : "";

  const common = {
    "aria-label": `Forma słowa ${baseForm}${stateLabel}`,
    "aria-invalid": status === "wrong" ? true : undefined,
    disabled,
    className: `inline-form-control border-0 bg-transparent px-1 text-left font-semibold shadow-none outline-none ring-0 focus:border-0 focus:shadow-none focus:outline-none focus:ring-0 focus-visible:border-0 focus-visible:shadow-none focus-visible:outline-none focus-visible:ring-0 disabled:opacity-100 min-w-0 max-w-full w-28 flex-1 ${compact ? "min-h-9 text-base" : "min-h-12 text-lg"} ${textClass}`,
    lang: "pl",
  } as const;

  return (
    <span
      className={`inline-flex min-w-0 max-w-full flex-wrap items-center gap-1 overflow-visible rounded-card border-2 px-2 align-baseline ${compact ? "py-0" : "py-1"} ${statusClass} ${focusClass}`}
    >
      <span className="min-w-0 max-w-full break-words text-sm font-medium text-muted" lang="pl">
        {baseForm}
      </span>
      <span className="text-muted" aria-hidden>
        →
      </span>
      <input
        {...common}
        {...answerInput}
        autoFocus={autoFocus && !disabled}
        enterKeyHint="done"
        value={value}
        placeholder="wpisz formę"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        onFocus={(event) => {
          setFocused(true);
          keepInputVisible(event.currentTarget);
        }}
        onChange={(e) => onChange(e.target.value)}
        onBlur={(event) => {
          setFocused(false);
          answerInput.onBlur(event);
        }}
      />
      <AttemptDots
        attemptsAllowed={attemptsAllowed}
        wrongCount={wrongCount}
        result={result}
        focused={focused}
      />
      {hint && <ExerciseSlot as="span" visible={!result}><HintButton hint={hint} compact={compact} /></ExerciseSlot>}
    </span>
  );
}

function AttemptDots({
  attemptsAllowed,
  wrongCount,
  result,
  focused,
  horizontal = false,
}: {
  attemptsAllowed: number;
  wrongCount: number;
  result: CheckResult | null;
  focused: boolean;
  horizontal?: boolean;
}) {
  const remaining = Math.max(0, attemptsAllowed - wrongCount);
  const label = horizontal && result ? (result.correct ? "Poprawnie" : "Odpowiedź ujawniona") : `Pozostało prób: ${remaining}`;
  return (
    <span
      className={`flex shrink-0 items-center gap-1 ${horizontal ? "flex-row" : "flex-col-reverse pl-1"}`}
      role="img"
      aria-label={label}
      title={label}
    >
      {Array.from({ length: attemptsAllowed }, (_, index) => {
        const className =
          index < wrongCount
            ? "bg-danger"
            : result && index === wrongCount
              ? result.correct
                ? "bg-ok"
                : "bg-danger"
              : focused && !result && index === wrongCount
                ? "bg-muted ring-2 ring-muted/30"
                : "bg-line";
        return (
          <span key={index} className={`size-1.5 rounded-full ${className}`} />
        );
      })}
    </span>
  );
}

function InlineSentencePrompt({
  exercise,
  value,
  disabled,
  status,
  attemptsAllowed,
  wrongCount,
  result,
  autoFocus,
  compact,
  onChange,
  onSubmit,
}: {
  exercise: Extract<Exercise, { mode: "typed" }>;
  value: string;
  disabled: boolean;
  status: ControlStatus;
  attemptsAllowed: number;
  wrongCount: number;
  result: CheckResult | null;
  autoFocus?: boolean;
  compact: boolean;
  onChange: (value: string) => void;
  onSubmit: (value: string) => void;
}) {
  const baseForm = baseFormOf(exercise);
  if (!baseForm) return <>{exercise.prompt}</>;

  const [before, after = ""] = exercise.prompt.split(GAP_MARK);
  return (
    <>
      {before}
      <InlineFormControl
        baseForm={baseForm}
        compact={compact}
        value={value}
        disabled={disabled}
        status={status}
        attemptsAllowed={attemptsAllowed}
        wrongCount={wrongCount}
        result={result}
        autoFocus={autoFocus}
        hint={hintForExercise(exercise)}
        onChange={onChange}
        onSubmit={onSubmit}
      />
      {after}
    </>
  );
}

function InlineWordPrompt({
  exercise,
  value,
  disabled,
  status,
  attemptsAllowed,
  wrongCount,
  result,
  autoFocus,
  onChange,
  onSubmit,
}: {
  exercise: Extract<Exercise, { mode: "typed" }>;
  value: string;
  disabled: boolean;
  status: ControlStatus;
  attemptsAllowed: number;
  wrongCount: number;
  result: CheckResult | null;
  autoFocus?: boolean;
  onChange: (value: string) => void;
  onSubmit: (value: string) => void;
}) {
  const baseForm = baseFormOf(exercise);
  if (!baseForm) return <>{exercise.prompt}</>;

  return (
    <InlineFormControl
      baseForm={baseForm}
      value={value}
      disabled={disabled}
      status={status}
      attemptsAllowed={attemptsAllowed}
      wrongCount={wrongCount}
      result={result}
      autoFocus={autoFocus}
      hint={hintForExercise(exercise)}
      onChange={onChange}
      onSubmit={onSubmit}
    />
  );
}

/**
 * Один рендерер на все типы упражнений.
 * R13: компонент обязан получать key от родителя, иначе стейт
 * предыдущего упражнения переживёт смену задания.
 */
export function ExerciseView({
  exercise,
  onAnswered,
  bare = false,
  showReadingText = true,
  autoFocus = true,
  showInstruction = true,
  leadingNumber,
  restoredResult,
  showSpeakButton = true,
  topLeftStatus,
  topRightAction,
  practice = false,
  compactBatch = false,
}: {
  exercise: Exercise;
  onAnswered: (
    r: CheckResult,
    ms: number,
    attempts: number,
    answer: string,
  ) => void;
  /** Рендерит содержимое без собственной карточки — для составных блоков. */
  bare?: boolean;
  /** Текст чтения можно вынести во внешний стабильный контейнер. */
  showReadingText?: boolean;
  /** Автофокус только для первого поля в пакетном задании. */
  autoFocus?: boolean;
  /** Показывать инструкцию над конкретным упражнением. */
  showInstruction?: boolean;
  /** Номер строки, который отображается перед предложением. */
  leadingNumber?: number;
  /** Результат упражнения, восстановленный из серверной истории. */
  restoredResult?: {
    result: CheckResult;
    answer: string;
    attempts: number;
  } | null;
  /** Переносит озвучку в нижнюю панель мобильного сценария. */
  showSpeakButton?: boolean;
  topLeftStatus?: ReactNode;
  topRightAction?: ReactNode;
  practice?: boolean;
  /** Compact numbered grammar rows, without changing standalone practice. */
  compactBatch?: boolean;
}) {
  const t = useTranslations("dailyWords");
  const [result, setResult] = useState<CheckResult | null>(null);
  const [feedback, setFeedback] = useState<CheckResult | null>(null);
  const [typed, setTyped] = useState("");
  const [builtIndexes, setBuiltIndexes] = useState<number[]>([]);
  const [wrongTries, setWrongTries] = useState<string[]>([]);
  const [lastSubmittedAnswer, setLastSubmittedAnswer] = useState("");
  const started = useRef(Date.now());
  const lastCheckedValue = useRef<string | null>(null);
  const autoPronouncedExercise = useRef<string | null>(null);
  const { pronounce } = usePronounce();

  useEffect(() => {
    if (!restoredResult) return;
    // Acknowledging a locally graded answer must not erase earlier wrong choices.
    if (compactBatch && result && lastSubmittedAnswer === restoredResult.answer && result.correct === restoredResult.result.correct && result.expected === restoredResult.result.expected) return;
    setResult(restoredResult.result);
    setFeedback(restoredResult.result);
    setTyped(restoredResult.answer);
    setLastSubmittedAnswer(restoredResult.answer);
    if (exercise.mode === "assemble") {
      setBuiltIndexes(
        letterIndexesForAnswer(exercise.letters, restoredResult.answer),
      );
    }
    setWrongTries(
      Array.from(
        {
          length: Math.max(
            0,
            restoredResult.attempts - (restoredResult.result.correct ? 1 : 0),
          ),
        },
        () => "",
      ),
    );
  }, [exercise.id, restoredResult, compactBatch]);

  useEffect(() => {
    if (
      restoredResult ||
      (exercise.kind !== "listen-write" && exercise.kind !== "listen-choice") ||
      exercise.mode === "assemble"
    )
      return;
    if (autoPronouncedExercise.current === exercise.id) return;
    const text = exercise.speakText ?? (exercise.mode === "typed" ? exercise.accepted[0] : undefined);
    if (!text) return;
    autoPronouncedExercise.current = exercise.id;
    pronounce(text);
  }, [exercise, exercise.id, pronounce, restoredResult]);

  const attemptsAllowed = exercise.attemptsAllowed ?? DEFAULT_ATTEMPTS;

  const isGapSentence =
    exercise.kind === "sentence-choice" || exercise.kind === "sentence-typed" || exercise.kind === "gap-fill";
  const compactSentence = isGapSentence && leadingNumber !== undefined;
  const isReading = exercise.kind === "reading-choice";
  const isListenWrite = exercise.kind === "listen-write";
  // The meaning must remain hidden until this listening answer is graded.
  // Vocabulary is already loaded by every word-practice entry point.
  const listeningMeaning = isListenWrite && exercise.lexemeId
    ? getCachedVocabulary()?.get(exercise.lexemeId)?.translation
    : undefined;
  const isListenChoice = exercise.kind === "listen-choice";
  const isSentence = isGapSentence || exercise.kind === "sentence-write";
  const baseForm =
    exercise.mode === "assemble" ? undefined : baseFormOf(exercise);
  const isInlineForm = exercise.mode === "typed" && Boolean(baseForm) && exercise.kind !== "sentence-write";
  const isFormChoice = exercise.mode === "choice" && (Boolean(baseForm) || isGapSentence);
  const sentenceTranslation = exercise.mode !== "assemble" && (exercise.kind === "sentence-choice" || exercise.kind === "sentence-typed") ? exercise.explanation : undefined;
  const choiceHint = isFormChoice && exercise.mode === "choice" ? hintForExercise(exercise) : undefined;
  const inlineStatus: ControlStatus = result
    ? result.correct
      ? "correct"
      : "wrong"
    : feedback && !feedback.correct && !typed
      ? "wrong"
      : wrongTries.includes(typed) && typed
        ? "wrong"
        : "empty";
  const speakText = isGapSentence
    ? exercise.prompt.replace(
        GAP_MARK,
        () => result ? (result.correct ? lastSubmittedAnswer.trim() || result.expected : result.expected) : "…",
      )
    : speakableTextOf(exercise);

  const hasPromptAudio = Boolean(speakText) && !isListenChoice && !isListenWrite;
  const promptAudio = hasPromptAudio && speakText ? <SpeakIcon text={speakText} size={practice || compactBatch ? "compact" : compactSentence ? "sm" : "md"} ariaLabel={compactSentence ? `Odtwórz zdanie: ${speakText}` : undefined} /> : undefined;

  function updateTyped(value: string) {
    lastCheckedValue.current = null;
    setTyped(value);
  }

  function submit(answer: string) {
    if (result) return;
    const normalized = answer.trim();
    if (!normalized || lastCheckedValue.current === normalized) return;
    lastCheckedValue.current = normalized;
    const r = check(exercise, answer);
    setFeedback(r);
    setLastSubmittedAnswer(answer);
    if (!r.correct && wrongTries.length + 1 < attemptsAllowed) {
      setWrongTries((w) => [...w, answer]);
      if (exercise.mode === "typed" && !isInlineForm) setTyped("");
      if (exercise.mode === "assemble") setBuiltIndexes([]);
      return;
    }
    const nextWrongTries = r.correct ? wrongTries : [...wrongTries, answer];
    if (!r.correct) setWrongTries(nextWrongTries);
    setResult(r);
    answerInput.ref.current?.blur();
    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      navigator.vibrate(r.correct ? 12 : [18, 35, 18]);
    }
    const spokenAnswer = isGapSentence
      ? exercise.prompt.replace(GAP_MARK, () => r.correct ? normalized : r.expected)
      : answerSpeakableText(exercise);
    if (spokenAnswer) pronounce(spokenAnswer);
    onAnswered(
      r,
      Date.now() - started.current,
      nextWrongTries.length + (r.correct ? 1 : 0),
      answer,
    );
  }

  // сборка по буквам: как только набрана нужная длина — проверяем
  useEffect(() => {
    if (exercise.mode !== "assemble" || result) return;
    const answer = builtIndexes
      .map((index) => exercise.letters[index])
      .join("");
    if (answer.length === exercise.answer.length) submit(answer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [builtIndexes]);

  function selectAssembledLetter(index: number) {
    if (feedback && !feedback.correct && !result) {
      setFeedback(null);
      setLastSubmittedAnswer("");
    }
    setBuiltIndexes((current) => [...current, index]);
  }

  const answerInput = useAnswerInput(submit, exercise.mode === "typed" && !isInlineForm && !result && !restoredResult);
  const shouldAutoFocus = autoFocus && exercise.mode === "typed" && exercise.kind !== "pronunciation" && !result && !restoredResult;
  const typedOutcome = result?.correct ?? (feedback && !feedback.correct && !typed ? false : undefined);
  const resultLabel = (correct: boolean) => t(correct ? "speech.correct" : "speech.incorrect");
  const answerField = exercise.mode === "typed" && !isInlineForm && (
    <input
      autoFocus={shouldAutoFocus}
      value={typed}
      disabled={Boolean(result)}
      {...answerInput}
      data-word-answer=""
      aria-label={exercise.instruction}
      enterKeyHint="done"
      aria-required="true"
      onFocus={practice ? undefined : (event) => keepInputVisible(event.currentTarget)}
      onChange={(e) => updateTyped(e.target.value)}
      placeholder={
        exercise.kind === "sentence-write"
          ? "Napisz zdanie"
          : exercise.kind === "sentence-typed"
            ? "Wpisz słowo"
            : exercise.kind === "listen-write"
              ? "Wpisz usłyszane słowo"
              : "Wpisz formę"
      }
      aria-invalid={practice && typedOutcome === false ? true : undefined}
      className={`h-12 w-full box-border appearance-none rounded-card border-2 text-center text-xl outline-none disabled:opacity-100 ${practice ? "px-10" : "px-3"} ${practice && typedOutcome !== undefined
        ? typedOutcome ? "border-ok bg-ok-bg text-ok-ink" : "border-danger bg-danger-bg text-danger-ink"
        : "border-line bg-card text-ink focus:border-primary"}`}
      lang="pl"
      autoCapitalize="off"
      autoCorrect="off"
      spellCheck={false}
    />
  );

  const answerStatus = compactBatch && isFormChoice && feedback ? (
    result ? (
      <p className={result.correct ? "text-ok-ink" : "text-danger-ink"}>
        {result.correct ? "Poprawnie" : "Odpowiedź ujawniona"}{!result.correct && <> · <span className="text-ok-ink">Poprawna odpowiedź: <strong>{result.expected}</strong></span></>}
      </p>
    ) : <p className="text-danger-ink">Spróbuj jeszcze raz.</p>
  ) : isGapSentence && result ? (
    <p className="text-ok-ink">Poprawna odpowiedź: <strong>{result.expected}</strong></p>
  ) : feedback?.correct ? (
    practice ? <span className="sr-only">{resultLabel(true)}</span> : <p className="font-medium text-ok-ink">Poprawnie</p>
  ) : feedback && exercise.mode !== "choice" && result ? (
    practice ? <p className="flex items-center gap-2 text-ok-ink"><span className="sr-only">Poprawna odpowiedź:</span><ExerciseResultMark correct /><strong>{feedback.expected}</strong></p>
      : <p className="text-ok-ink">Poprawna odpowiedź: <strong>{feedback.expected}</strong></p>
  ) : practice && result ? <span className="sr-only">{resultLabel(result.correct)}</span> : null;

  const meaningLine = listeningMeaning ? (
    <p lang="ru" className="text-ink">
      <span className="text-muted">{t("wordMeaning")}: </span>
      <strong>{listeningMeaning}</strong>
    </p>
  ) : null;

  const answerFeedback = practice && isListenChoice && speakText ? (
    result && <p className="flex items-center gap-2 font-medium text-ok-ink"><ExerciseResultMark correct={result.correct} label={resultLabel(result.correct)} /><strong lang="pl">{speakText}</strong></p>
  ) : listeningMeaning ? (
    <div className="space-y-1">
      {answerStatus}
      {result && meaningLine}
    </div>
  ) : isGapSentence ? (
    <div className="space-y-1">{answerStatus}{result && sentenceTranslation && <p className="text-muted" lang="ru">{sentenceTranslation}</p>}</div>
  ) : answerStatus;

  // Reserve feedback before grading so the input and subsequent controls stay put.
  const feedbackReserve = compactBatch && isFormChoice && exercise.mode === "choice" ? (
    <div className="space-y-1"><p>Odpowiedź ujawniona · Poprawna odpowiedź: <strong>{exercise.answer}</strong></p>{sentenceTranslation && <p>{sentenceTranslation}</p>}</div>
  ) : isGapSentence && exercise.mode !== "assemble" ? (
    <div className="space-y-1"><p>Poprawna odpowiedź: <strong>{exercise.mode === "typed" ? exercise.accepted[0] : exercise.answer}</strong></p>{sentenceTranslation && <p>{sentenceTranslation}</p>}</div>
  ) : practice && isListenChoice && speakText ? <p className="font-medium">✓ {speakText}</p> : listeningMeaning ? (
    <div className="space-y-1">
      <p>Poprawna odpowiedź: <strong>{exercise.mode === "typed" ? exercise.accepted[0] : exercise.answer}</strong></p>
      {meaningLine}
    </div>
  ) : exercise.mode === "choice"
    ? <p className="font-medium">Poprawnie</p>
    : <p>Poprawna odpowiedź: <strong>{exercise.mode === "typed" ? exercise.accepted[0] : exercise.answer}</strong></p>;

  const layout = exerciseLayout(exercise, practice);
  const content = (
    <ExerciseContent compact={compactSentence || compactBatch} practice={practice}>
      <ExercisePromptArea practice={practice} layout={layout}>
        <Stack gap={compactBatch ? "xs" : "sm"} align="center" className="w-full min-w-0">
          {showInstruction && (
            <div className={practice && (isListenWrite || isListenChoice) ? "flex w-full items-center justify-between gap-2" : "text-center"}>
              <span className="text-xs tracking-wide text-muted uppercase">{exercise.instruction}</span>
              {practice && (isListenWrite || isListenChoice) && speakText && (
                <SpeakIcon text={speakText} size="compact" ariaLabel="Odtwórz wymowę" />
              )}
            </div>
          )}
          {exercise.kind === "collocation-guided" &&
            exercise.mode === "choice" &&
            exercise.translation && (
              <span className="text-center text-sm text-muted" lang="ru">
                {exercise.translation}
              </span>
            )}
          {showReadingText &&
            exercise.mode === "choice" &&
            isReading &&
            exercise.readingText && (
              <div className="w-full rounded-card bg-soft2 p-4" lang="pl">
                <p className="mb-2 text-xs tracking-wide text-muted uppercase">
                  Tekst
                </p>
                <p className="whitespace-pre-wrap text-left text-base leading-7">
                  {exercise.readingText}
                </p>
              </div>
            )}
          {!isListenWrite && !isListenChoice && <ExercisePrompt
            numbered={leadingNumber !== undefined}
            compact={compactSentence}
            placement={isGapSentence && !compactSentence ? "stacked" : compactSentence || leadingNumber !== undefined || isSentence || isInlineForm || isFormChoice ? "inline" : "side"}
            audio={promptAudio}
            audioVisible={showSpeakButton}
          >
            {leadingNumber !== undefined && (
              <span className={`shrink-0 font-semibold text-muted ${compactSentence ? "text-sm" : "text-base sm:text-lg"}`}>
                {leadingNumber}.
              </span>
            )}
              <span
                className={
                  isReading
                    ? "min-w-0 max-w-full break-words whitespace-pre-wrap text-left text-base leading-7"
                    : compactSentence
                      ? "min-w-0 flex-1 break-words text-left text-base leading-snug"
                      : `min-w-0 max-w-full break-words ${leadingNumber !== undefined ? "text-left" : "text-center"} font-semibold ${isSentence ? "text-base sm:text-lg" : "text-lg sm:text-xl"}`
                }
              >
                {isInlineForm && exercise.mode === "typed" ? (
                  isGapSentence ? (
                    <InlineSentencePrompt
                      exercise={exercise}
                      compact={compactSentence}
                      value={typed}
                      disabled={Boolean(result)}
                      status={inlineStatus}
                      attemptsAllowed={attemptsAllowed}
                      wrongCount={wrongTries.length}
                      result={result}
                      autoFocus={shouldAutoFocus}
                      onChange={updateTyped}
                      onSubmit={submit}
                    />
                  ) : (
                    <InlineWordPrompt
                      exercise={exercise}
                      value={typed}
                      disabled={Boolean(result)}
                      status={inlineStatus}
                      attemptsAllowed={attemptsAllowed}
                      wrongCount={wrongTries.length}
                      result={result}
                      autoFocus={shouldAutoFocus}
                      onChange={updateTyped}
                      onSubmit={submit}
                    />
                  )
                ) : isGapSentence && exercise.mode === "choice" ? (
                  <>
                    {exercise.prompt.split(GAP_MARK)[0]}
                    <span className="inline-grid max-w-full align-baseline underline underline-offset-4">
                      <ExerciseSlot as="span" visible={false} className="col-start-1 row-start-1 min-w-0 break-words font-semibold">{exercise.answer}</ExerciseSlot>
                      <span className={`col-start-1 row-start-1 min-w-0 break-words font-semibold ${result ? "text-ok-ink" : "text-primary"}`}>{result ? result.expected : "____"}</span>
                    </span>
                    {exercise.prompt.split(GAP_MARK).slice(1).join(GAP_MARK)}
                  </>
                ) : (
                  exercise.prompt
                )}
              </span>
          </ExercisePrompt>}
          {isFormChoice && (compactBatch ? (
            <Row gap="xs" align="center" justify="between" wrap className="w-full min-w-0">
              {baseForm && isGapSentence && <span className="min-w-0 max-w-full break-words text-sm text-muted" lang="pl">({baseForm})</span>}
              <Row gap="xs" align="center" className="ml-auto min-w-0" wrap>
                <span className="text-xs text-muted">{result ? (result.correct ? "Poprawnie" : "Koniec prób") : `Próby: ${Math.max(0, attemptsAllowed - wrongTries.length)}`}</span>
                <AttemptDots attemptsAllowed={attemptsAllowed} wrongCount={wrongTries.length} result={result} focused={false} horizontal />
                {choiceHint && <ExerciseSlot as="span" visible={!result}><HintButton hint={choiceHint} compact batch /></ExerciseSlot>}
              </Row>
            </Row>
          ) : (
            <Row gap="sm" align="center" justify="center" wrap className="w-full min-w-0">
              {baseForm && isGapSentence && <span className="max-w-full break-words rounded-card bg-soft px-2 py-1 text-sm text-muted" lang="pl">{baseForm}</span>}
              <AttemptDots attemptsAllowed={attemptsAllowed} wrongCount={wrongTries.length} result={result} focused={false} />
              {choiceHint && <ExerciseSlot as="span" visible={!result}><HintButton hint={choiceHint} compact /></ExerciseSlot>}
            </Row>
          ))}
          {(isListenWrite || isListenChoice) && speakText && (!practice || !showInstruction) && (
            <ExercisePrompt placement="center" audio={<SpeakIcon text={speakText} size={practice ? "compact" : "md"} ariaLabel="Odtwórz wymowę" />} />
          )}
        </Stack>
      </ExercisePromptArea>

      {exercise.mode === "choice" && (
        <ExerciseOptions options={exercise.options}
          outcomeFor={(option) => result && option === exercise.answer ? "correct"
            : wrongTries.includes(option) || (result && !result.correct && option === lastSubmittedAnswer) ? "wrong"
              : !isFormChoice && feedback && !feedback.correct && option === feedback.expected ? "correct" : "none"}
          disabledFor={(option) => Boolean(result) || wrongTries.includes(option)}
          onSelect={submit} />
      )}

      {isListenChoice && speakText && !practice && <ExerciseSlot visible={Boolean(result)} className="text-center font-medium"><p lang="pl">{speakText}</p></ExerciseSlot>}

      {answerField && <ExerciseAnswerForm onSubmit={() => submit(answerInput.ref.current?.value ?? typed)}>
        {practice ? <div className="relative">
          {answerField}
          <div className="absolute inset-y-0 right-0 flex w-11 items-center justify-center">
            {result || typedOutcome === false ? (
              <ExerciseResultMark correct={typedOutcome} label={typedOutcome === undefined ? undefined : resultLabel(typedOutcome)} />
            ) : (
              <button type="submit" aria-label={t("check")} title={t("check")} disabled={!typed.trim()}
                onPointerDown={(event) => event.preventDefault()}
                className="flex size-11 items-center justify-center rounded-card text-primary disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary">
                <span aria-hidden="true">→</span>
              </button>
            )}
          </div>
        </div> : answerField}
      </ExerciseAnswerForm>}

      {exercise.mode === "assemble" && (
        <Stack gap={practice ? "sm" : "md"} data-exercise-assembly="">
          <div className="flex items-center gap-2">
            <div
              className={`min-h-12 min-w-0 flex-1 overflow-x-auto whitespace-nowrap rounded-card border px-3 py-2 text-center text-2xl tracking-widest ${
                result
                  ? result.correct
                    ? "border-ok bg-ok-bg text-ok-ink"
                    : "border-danger bg-danger-bg text-danger-ink"
                  : feedback && !feedback.correct
                    ? "border-danger bg-danger-bg text-danger-ink"
                    : "border-dashed border-line"
              }`}
            >
              {feedback && !feedback.correct && !result
                ? lastSubmittedAnswer
                : builtIndexes.length
                  ? builtIndexes.map((index, position) => (
                      <button
                        key={`${index}-${position}`}
                        type="button"
                        disabled={Boolean(result)}
                        aria-label={`Usuń literę ${exercise.letters[index]}`}
                        onClick={() =>
                          setBuiltIndexes((current) =>
                            current.filter((_, i) => i !== position),
                          )
                        }
                        className="rounded px-0.5 hover:bg-soft2"
                      >
                        {exercise.letters[index]}
                      </button>
                    ))
                  : " "}
            </div>
            {practice && <ExerciseResultMark correct={result?.correct ?? (feedback && !feedback.correct ? false : undefined)} label={feedback ? resultLabel(feedback.correct) : undefined} />}
            <AttemptDots
              attemptsAllowed={attemptsAllowed}
              wrongCount={wrongTries.length}
              result={result}
              focused={false}
            />
          </div>
          <div className="flex flex-wrap justify-center gap-1" data-exercise-letters="">
            {exercise.letters.map((l, idx) =>
              (
                <button
                  key={`${l}-${idx}`}
                  type="button"
                  disabled={Boolean(result) || builtIndexes.includes(idx)}
                  aria-hidden={builtIndexes.includes(idx) || undefined}
                  onClick={() => selectAssembledLetter(idx)}
                  className={`${practice ? "size-11" : "size-12"} rounded-card bg-soft text-xl font-medium hover:bg-soft2 disabled:opacity-40 ${builtIndexes.includes(idx) ? "invisible" : ""}`}
                >
                  {l}
                </button>
              ),
            )}
          </div>
          <ExerciseSlot visible={builtIndexes.length > 0 && !result}>
            <Button variant="ghost" size="sm" disabled={builtIndexes.length === 0 || Boolean(result)} onClick={() => setBuiltIndexes([])}>
              Wyczyść
            </Button>
          </ExerciseSlot>
        </Stack>
      )}

      <ExerciseFeedback size={listeningMeaning ? "speech" : exercise.mode === "typed" ? "double" : "single"} reserve={feedbackReserve}>{answerFeedback}</ExerciseFeedback>
    </ExerciseContent>
  );

  return (
    <ExerciseCard bare={bare} practice={practice} layout={layout} tone={result ? (result.correct ? "correct" : "wrong") : "neutral"}
      metadata={(topLeftStatus || topRightAction) && <>{topLeftStatus && <div className={practice ? "min-w-0 flex-1" : undefined}>{topLeftStatus}</div>}{topRightAction}</>}>
      {content}
    </ExerciseCard>
  );
}

/**
 * Пошаговый пакет однотипных заданий. Все ответы сохраняются поштучно, но
 * пользователю блок показывается как одно задание с нумерованными строками.
 */
export function ExerciseBatch({
  exercises,
  onAnswered,
  onComplete,
  onReset,
  canReset = true,
  dayNumber,
  completedTitle,
  completedDescription,
  blockTitle,
  blockDescription,
  showWrongFrame = false,
  compactGrammar = false,
}: {
  exercises: Exercise[];
  onAnswered: (
    exercise: Exercise,
    result: CheckResult,
    ms: number,
    attempts: number,
    answer: string,
  ) => void;
  onComplete: () => void;
  onReset?: () => void;
  canReset?: boolean;
  dayNumber: number;
  completedTitle: string;
  completedDescription: string;
  blockTitle?: string;
  blockDescription?: string;
  /** В лексическом блоке ошибка должна оставаться видимой после ответа. */
  showWrongFrame?: boolean;
  compactGrammar?: boolean;
}) {
  const state = useAppState();
  const [completedIds, setCompletedIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [answeredCorrectness, setAnsweredCorrectness] = useState<
    Record<string, boolean>
  >({});
  const [resetting, setResetting] = useState(false);
  const [resetVersion, setResetVersion] = useState(0);
  const completionNotified = useRef(false);

  useEffect(() => {
    if (
      exercises.length > 0 &&
      completedIds.size === exercises.length &&
      !completionNotified.current
    ) {
      completionNotified.current = true;
      onComplete();
    }
  }, [completedIds, exercises.length, onComplete]);

  const restored = new Map(
    (state?.exerciseResults ?? [])
      .filter((result) => result.dayNumber === dayNumber)
      .map((result) => [result.exerciseId, result]),
  );
  const groups = (["choice", "typed", "write"] as const)
    .map((type) => ({
      type,
      exercises: exercises.filter((exercise) =>
        type === "choice"
          ? exercise.mode === "choice"
          : type === "write"
            ? exercise.kind === "sentence-write"
            : exercise.mode === "typed" && exercise.kind !== "sentence-write",
      ),
    }))
    .filter((group) => group.exercises.length > 0);

  const activeGroupIndex = groups.findIndex((group) =>
    group.exercises.some((exercise) => !completedIds.has(exercise.id)),
  );
  const activeGroup = activeGroupIndex >= 0 ? groups[activeGroupIndex] : null;
  const visibleGroup = activeGroup ?? (compactGrammar ? groups.at(-1) : undefined);
  const visibleGroupIndex = activeGroupIndex >= 0 ? activeGroupIndex : groups.length - 1;
  const completedCount = exercises.filter(exercise => completedIds.has(exercise.id)).length;

  async function resetBlock() {
    if (resetting || !canReset) return;
    setResetting(true);
    const ok = await resetExerciseResults(
      dayNumber,
      exercises.map((exercise) => exercise.id),
    );
    if (ok) {
      completionNotified.current = false;
      setCompletedIds(new Set());
      setAnsweredCorrectness({});
      setResetVersion(version => version + 1);
      onReset?.();
    }
    setResetting(false);
  }

  useEffect(() => {
    setCompletedIds(current => new Set(
      exercises
        .filter(exercise => restored.has(exercise.id) || (compactGrammar && current.has(exercise.id)))
        .map(exercise => exercise.id),
    ));
  }, [dayNumber, exercises, state?.exerciseResults, compactGrammar]);

  function handleAnswered(
    exercise: Exercise,
    result: CheckResult,
    ms: number,
    attempts: number,
    answer: string,
  ) {
    setAnsweredCorrectness((current) => ({
      ...current,
      [exercise.id]: result.correct,
    }));
    onAnswered(exercise, result, ms, attempts, answer);
    setCompletedIds((current) => {
      const next = new Set(current);
      next.add(exercise.id);
      return next;
    });
  }

  const completion = (
      <Stack
        gap="md"
        className="mx-auto w-full max-w-(--container-exercise)"
        align="center"
      >
        <div className="w-full rounded-card border border-ok bg-ok-bg px-4 py-4 text-center">
          <p className="font-semibold text-ok-ink">{completedTitle}</p>
          <p className="mt-1 text-sm text-muted">{completedDescription}</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={resetting || !canReset}
          onClick={() => void resetBlock()}
        >
          {resetting ? "Przygotowuję…" : "Powtórz blok"}
        </Button>
      </Stack>
  );
  if (!visibleGroup) return completion;

  const content = (
    <Stack gap={compactGrammar ? "sm" : "lg"} className="mx-auto w-full min-w-0 max-w-(--container-exercise)">
      {blockTitle && (
        <Stack gap="xs">
          <p className="text-left text-sm font-semibold tracking-wide text-muted uppercase">
            {blockTitle}
          </p>
          {blockDescription && (
            <p className="text-left text-sm text-muted">{blockDescription}</p>
          )}
        </Stack>
      )}
      {compactGrammar && (
        <Stack gap="xs">
          <Row justify="between" align="center" wrap>
            <span className="text-xs text-muted">Ukończone zadania</span>
            <span className="text-sm font-medium tabular-nums">{completedCount}/{exercises.length}</span>
          </Row>
          <div role="progressbar" aria-label="Ukończone zadania" aria-valuemin={0} aria-valuemax={exercises.length} aria-valuenow={completedCount} className="h-1.5 overflow-hidden rounded-full bg-soft2">
            <div className="h-full rounded-full bg-primary" style={{ width: `${exercises.length ? completedCount / exercises.length * 100 : 0}%` }} />
          </div>
        </Stack>
      )}
      <Stack gap={compactGrammar ? "xs" : "sm"}>
        <p className="text-left text-sm tracking-wide text-muted uppercase">
          {visibleGroup.exercises[0]!.instruction}
        </p>
        <p className="text-left text-xs text-muted">
          Blok {visibleGroupIndex + 1} z {groups.length}
        </p>
      </Stack>
      {visibleGroup.exercises.map((exercise, index) => (
        <div
          key={compactGrammar ? `${resetVersion}:${exercise.id}` : exercise.id}
          className={
            compactGrammar ? "w-full min-w-0 border-t border-line pt-3" : showWrongFrame &&
            (answeredCorrectness[exercise.id] ??
              restored.get(exercise.id)?.correct) === false
              ? "w-full rounded-card border-2 border-danger bg-danger-bg px-2 py-1"
              : showWrongFrame ? "w-full rounded-card border-2 border-transparent px-2 py-1" : "w-full"
          }
        >
          <ExerciseView
            exercise={exercise}
            bare
            compactBatch={compactGrammar}
            autoFocus={index === 0 && Boolean(activeGroup)}
            showInstruction={false}
            leadingNumber={index + 1}
            restoredResult={
              restored.get(exercise.id)
                ? {
                    result: {
                      correct: restored.get(exercise.id)!.correct,
                      expected: restored.get(exercise.id)!.expected,
                      errorKind:
                        restored.get(exercise.id)!.errorKind ?? undefined,
                    },
                    answer: restored.get(exercise.id)!.answer,
                    attempts: restored.get(exercise.id)!.attempts,
                  }
                : null
            }
            onAnswered={(result, ms, attempts, answer) =>
              handleAnswered(exercise, result, ms, attempts, answer)
            }
          />
        </div>
      ))}
      {!activeGroup && completion}
    </Stack>
  );
  return compactGrammar ? <Card data-grammar-batch="">{content}</Card> : content;
}

/** Пакет грамматических заданий с прежним текстом интерфейса. */
export function GrammarExerciseBatch(
  props: Omit<
    Parameters<typeof ExerciseBatch>[0],
    "completedTitle" | "completedDescription"
  >,
) {
  return (
    <ExerciseBatch
      {...props}
      compactGrammar
      completedTitle="Blok gramatyki ukończony"
      completedDescription="Wynik zapisany. Możesz przejść dalej albo powtórzyć blok."
    />
  );
}

/** Обязательный пакет слов: 10 вводов и 10 выборов. */
export function VocabularyExerciseBatch(
  props: Omit<
    Parameters<typeof ExerciseBatch>[0],
    "completedTitle" | "completedDescription"
  >,
) {
  return (
    <ExerciseBatch
      {...props}
      showWrongFrame
      completedTitle="Minimum leksykalne ukończone"
      completedDescription="10 słów wpisanych i 10 słów wybranych. Możesz przejść dalej."
    />
  );
}
