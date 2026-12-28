import type { ReactNode } from "react";
import type { ArenaSoloLiveList } from "@hooma/contracts/arena-solo";
import "../arena-parts.css";
import { shortName } from "../athlete-name";
import { GladiatorFace } from "../gladiators/GladiatorFace";
import { PersonButton } from "../PersonButton";
import { SOLO_KIND } from "./solo-text";

/** One athlete live alone: who, what it is called, and what you can do about it. */
export function SoloRow({
  live,
  detail,
  children,
}: {
  readonly live: ArenaSoloLiveList["items"][number];
  readonly detail?: string;
  readonly children: ReactNode;
}) {
  const circle = live.kind === "JAM_CYPHER" ? " · no votes" : "";
  return (
    <li>
      <PersonButton person={live.athlete}>
        <GladiatorFace athlete={live.athlete} />
      </PersonButton>
      <div className="arena-rows__who">
        <b dir="auto">{live.name}</b>
        <small>{detail ?? `${shortName(live.athlete)} · ${SOLO_KIND[live.kind]}${circle}`}</small>
      </div>
      {children}
    </li>
  );
}
