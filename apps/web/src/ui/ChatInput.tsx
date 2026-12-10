import { useState } from "react";
import { graphemeLength, normalizeInput, shouldSubmit } from "./ime";

const MAX = 500;

export function ChatInput(props: { placeholder: string; sendLabel: string; onSend: (text: string) => void }) {
  const [text, setText] = useState("");
  const send = () => {
    const t = normalizeInput(text);
    if (!t || graphemeLength(t) > MAX) return;
    props.onSend(t);
    setText("");
  };
  return (
    <div className="chat-input">
      <textarea
        value={text}
        rows={2}
        placeholder={props.placeholder}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (shouldSubmit({ ...e, isComposing: e.nativeEvent.isComposing, keyCode: e.keyCode })) {
            e.preventDefault();
            send();
          }
        }}
      />
      <button onClick={send}>{props.sendLabel}</button>
    </div>
  );
}
