import { useEffect, useRef } from "react";

const TIPS = {
  map: {
    title: "Compare meeting spots",
    text: "Choose a numbered pin or a venue name below the map to see how the group’s commute changes.",
  },
  venue: {
    title: "Get to know the venue",
    text: "Open Venue details to find the address, pricing information and links.",
  },
  trips: {
    title: "Compare someone’s travel options",
    text: "Open a person’s row for times and fares. Use Preview to show a route on the map.",
  },
};

export type ResultsTipStep = keyof typeof TIPS;

type Props = {
  step: ResultsTipStep;
  focus: boolean;
  onNext: () => void;
  onDismiss: () => void;
};

export function ResultsTip({ step, focus, onNext, onDismiss }: Props) {
  const ref = useRef<HTMLElement>(null);
  const { title, text } = TIPS[step];

  useEffect(() => {
    if (!focus || !ref.current) return;
    ref.current.focus({ preventScroll: true });
    ref.current.scrollIntoView({ block: "nearest" });
  }, [focus, step]);

  return (
    <aside ref={ref} className="results-tip" aria-label={title} tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key === "Escape") onDismiss();
      }}>
      <div className="results-tip__main">
        <strong>{title}</strong>
        <p>{text}</p>
      </div>
      <button type="button" className="results-tip__close" onClick={onDismiss}
        aria-label="Dismiss tips"><span aria-hidden>×</span></button>
      <button type="button" className="results-tip__next" onClick={onNext}>
        {step === "trips" ? "Done" : "Next tip"}
      </button>
    </aside>
  );
}
