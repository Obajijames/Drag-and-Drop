// Shared event names so the upload drawer can open from anywhere without a
// circular import.
export const OPEN_UPLOAD_NOTES_EVENT = 'notestobook:open-upload-notes';
// Dispatched before any drawer-opening click or view navigation so whichever
// drawer is already open gets killed first. Only one drawer may ever be on
// screen.
export const CLOSE_DRAWERS_EVENT = 'notestobook:close-drawers';
export const OPEN_BOOK_EVENT = 'notestobook:open-book';
