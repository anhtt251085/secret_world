import { useEffect, useRef, useState } from "react";
import { graphemeLength, normalizeInput, shouldSubmit } from "./ime";
import { canListen, listen } from "./voice";

const MAX = 500;

export interface TalkOptions {
  lang: string;
  talkLabel: string;
  listeningLabel: string;
  /** What the user said out loud (speech-to-text). */
  onSpoken: (text: string) => void;
}

export function ChatInput(props: { placeholder: string; sendLabel: string; onSend: (text: string) => void; talk?: TalkOptions }) {
  const [text, setText] = useState("");
  const [listening, setListening] = useState(false);
  const stopRef = useRef<(() => void) | null>(null);
  useEffect(() => () => stopRef.current?.(), []);
  const send = () => {
    const t = normalizeInput(text);
    if (!t || graphemeLength(t) > MAX) return;
    props.onSend(t);
    setText("");
  };
  const talk = () => {
    if (!props.talk) return;
    if (listening) return stopRef.current?.();
    const { done, stop } = listen(props.talk.lang);
    stopRef.current = stop;
    setListening(true);
    const onSpoken = props.talk.onSpoken;
    done
      .then((heard) => {
        const t = normalizeInput(heard);
        if (t && graphemeLength(t) <= MAX) onSpoken(t);
      })
      .catch(() => undefined)
      .finally(() => {
        stopRef.current = null;
        setListening(false);
      });
  };
  return (
    <div className="chat-input">
      <textarea
        value={text}
        rows={2}
        placeholder={listening && props.talk ? props.talk.listeningLabel : props.placeholder}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (shouldSubmit({ ...e, isComposing: e.nativeEvent.isComposing, keyCode: e.keyCode })) {
            e.preventDefault();
            send();
          }
        }}
      />
      {props.talk && canListen() && (
        <button
          type="button"
          className={`talk${listening ? " listening" : ""}`}
          aria-pressed={listening}
          aria-label={listening ? props.talk.listeningLabel : props.talk.talkLabel}
          title={props.talk.talkLabel}
          onClick={talk}
        >
          🎤
        </button>
      )}
      <button onClick={send}>{props.sendLabel}</button>
    </div>
  );
}
