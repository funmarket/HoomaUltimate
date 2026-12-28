import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { keepArenaAge, readArenaAge, type ArenaAgeAnswer } from "./arena-age-answer";
import "./arena-age-gate.css";

/** The first time into Arena: how old are you. Never asked again once answered. */
export function ArenaAgeGate() {
  const [asking, setAsking] = useState(() => readArenaAge() === null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element || element.open) return;
    if (typeof element.showModal === "function") element.showModal();
    else element.open = true;
    // No answer is picked for them, so neither button starts with the focus ring.
    element.focus();
  }, []);
  if (!asking) return null;

  function answer(age: ArenaAgeAnswer) {
    keepArenaAge(age);
    setAsking(false);
  }

  return createPortal(
    <dialog
      ref={dialog}
      className="arena-age-gate"
      aria-labelledby="arena-age-gate-title"
      tabIndex={-1}
      // It needs an answer: Escape does not close it.
      onCancel={(event) => event.preventDefault()}
    >
      <div className="arena-age-gate__art">
        <img
          className="arena-age-gate__hero"
          src="/arena/age-gate/hero.webp"
          width={852}
          height={1132}
          alt="HOOMA Arena, 16+"
        />
      </div>
      <div className="arena-age-gate__ask">
        <h2 id="arena-age-gate-title">Confirm your age</h2>
        <p>To create a Gladiator Card and accept challenges.</p>
        <button type="button" className="arena-age-gate__yes" onClick={() => answer("16+")}>
          I’m 16 or older
        </button>
        <button type="button" className="arena-age-gate__no" onClick={() => answer("under")}>
          I’m under 16
        </button>
      </div>
    </dialog>,
    document.body,
  );
}
