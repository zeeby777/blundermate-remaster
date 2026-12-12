import { useState } from "react";
import { Modal } from "./Modal";

interface NamePromptModalProps {
  open: boolean;
  guestHandle: string;
  onSave: (name: string) => void;
  onStayAnonymous: () => void;
}

export function NamePromptModal({
  open,
  guestHandle,
  onSave,
  onStayAnonymous,
}: NamePromptModalProps) {
  const [value, setValue] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (value.trim()) {
      onSave(value.trim());
    } else {
      onStayAnonymous();
    }
  };

  return (
    <Modal
      open={open}
      onClose={onStayAnonymous}
      title="Pick a name"
      maxWidth="max-w-sm"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <p className="text-xs text-[#9C968B] leading-relaxed">
          Optional display name for the leaderboard, or stay as{" "}
          <span className="tabular-nums text-[#ECE8DF]">{guestHandle}</span>.
        </p>

        <input
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Your name"
          maxLength={18}
          autoFocus
          className="w-full rounded border border-[#36322C] bg-[#161512] px-3 py-2.5 text-sm text-[#ECE8DF] placeholder-[#5E5951] outline-none focus:border-[#6D914E] transition"
        />

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onStayAnonymous}
            className="rounded border border-[#302D28] bg-[#24221E] hover:bg-[#2C2924] text-[#C8C2B6] hover:text-[#ECE8DF] font-medium py-2 px-3 text-xs sm:text-sm transition cursor-pointer"
          >
            No, thanks
          </button>
          <button
            type="submit"
            disabled={!value.trim()}
            className="rounded bg-[#6D914E] hover:bg-[#7AA058] disabled:opacity-45 disabled:hover:bg-[#6D914E] text-white font-semibold py-2 px-3 text-xs sm:text-sm transition cursor-pointer disabled:cursor-not-allowed"
          >
            Save
          </button>
        </div>
      </form>
    </Modal>
  );
}
