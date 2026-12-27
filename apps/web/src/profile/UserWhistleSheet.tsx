import { UserWhistlePanel } from "./UserWhistlePanel";
import { useModalDialog } from "./use-modal-dialog";
import "./user-whistle-sheet.css";

/** The direct Whistle conversation with one person, opened on its own without their User Card. */
export function UserWhistleSheet({
  username,
  displayName,
  onClose,
  tone,
}: {
  readonly username: string;
  readonly displayName: string;
  readonly onClose: () => void;
  /** Set when an Athlete Passport opens it, to wear the Passport's colours. */
  readonly tone?: "passport";
}) {
  const dialogRef = useModalDialog(onClose);
  return (
    <dialog
      ref={dialogRef}
      className="user-whistle-sheet"
      data-tone={tone}
      aria-label={`Whistle ${displayName}`}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <UserWhistlePanel username={username} recipientName={displayName} compact onClose={onClose} />
    </dialog>
  );
}
