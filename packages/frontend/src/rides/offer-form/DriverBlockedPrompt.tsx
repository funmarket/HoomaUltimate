import { PromptDialog } from "../../dialogs/PromptDialog";

/** The server's two reasons for refusing to publish: who may drive is its decision, not the form's. */
const BLOCKS = {
  RIDE_DRIVER_REGISTRATION_INCOMPLETE: {
    title: "Create your Driver Card",
    message: "Drivers need a Driver Card before an offer can be published. You create it once.",
    action: "Create account",
  },
  RIDE_DRIVER_PHONE_REQUIRED: {
    title: "Confirm your number",
    message: "Confirm your number on your Driver Card before publishing. You do this once.",
    action: "Confirm your number",
  },
} as const;

export type DriverBlock = keyof typeof BLOCKS;

export const isDriverBlock = (code: string | undefined): code is DriverBlock =>
  code !== undefined && Object.hasOwn(BLOCKS, code);

export function DriverBlockedPrompt({
  block,
  onClose,
}: {
  readonly block: DriverBlock;
  readonly onClose: () => void;
}) {
  const { title, message, action } = BLOCKS[block];
  return (
    <PromptDialog
      title={title}
      message={message}
      action={{ label: action, to: "/profile/driver-card/register" }}
      closeLabel="Home"
      closeTo="/"
      onClose={onClose}
    />
  );
}
