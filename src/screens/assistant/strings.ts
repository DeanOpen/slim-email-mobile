import i18n from "@core/i18n";

const assistant = {
  title: "Assistant",
  back: "Back to mail",
  ask: "Ask about your mail",
  draftNote: "Approving saves it to Drafts. Nothing is sent.",
  history: "Chats",
  suggest: { reply: "Reply about the offsite", archive: "Archive GitHub mail in my inbox" },
  rename: "Rename", renameTitle: "Rename chat", name: "Name", save: "Save",
  delete: "Delete", deleted: "Chat deleted",
  options: "Options for {{title}}",
  noteLabel: "What should change?", noteHint: "Optional. The assistant tries again with this in mind.",
  waiting: "Nothing happens until you approve",
  restored: "Put back",
};

i18n.addResourceBundle("en", "mobile", { assistant }, true, true);
