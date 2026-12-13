/**
 * Sports and categories as compact inline text. A tag with an action is a plain accent-coloured
 * button (it applies the page's existing discovery filter); without one it is ordinary text.
 */
export function GearUpTagText({
  tags,
  leading = false,
}: {
  readonly tags: readonly {
    readonly key: string;
    readonly label: string;
    readonly select?: (() => void) | undefined;
  }[];
  /** Whether text (such as the brand) already precedes the first tag. */
  readonly leading?: boolean;
}) {
  return (
    <>
      {tags.map((tag, index) => (
        <span key={tag.key}>
          {index > 0 || leading ? " · " : null}
          {tag.select ? (
            <button type="button" className="gear-up-tag-action" onClick={tag.select}>
              {tag.label}
            </button>
          ) : (
            tag.label
          )}
        </span>
      ))}
    </>
  );
}
