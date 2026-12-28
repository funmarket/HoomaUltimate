import { JoinArenaFix } from "../challenges/JoinArenaFix";
import type { useTake } from "./use-take";

/** What went wrong with an answer, and the way past it. */
export function TakeAnswer({ take }: { readonly take: ReturnType<typeof useTake> }) {
  const joining = take.fix === "JOIN" || take.fix === "JOINING";
  return (
    <>
      {take.error ? (
        <p className="arena-note" role="alert">
          {take.error}
        </p>
      ) : null}
      {take.fix === "JOINED" ? (
        <p className="arena-note" role="status">
          You are in Arena now. Tap it again.
        </p>
      ) : null}
      {joining ? <JoinArenaFix busy={take.fix === "JOINING"} onJoin={take.join} /> : null}
    </>
  );
}
