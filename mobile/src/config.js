// Every setting of the app in one place. All wording is in strings.js, all colours are in theme.js.

// Filled in on the first "Connect" screen. Example: 'http://192.168.0.12:5000'. Empty = the person types or scans it.
export const DEFAULT_SERVER = '';
export const API_PREFIX = '/api';
// Added when someone types only an IP address, such as 192.168.0.12
export const DEFAULT_PORT = '5000';

export const NOTIFICATION_POLL_MS = 15000;
export const MESSAGE_POLL_MS = 5000;

// A phone that left the campus Wi-Fi gets no answer at all, so every request needs a time limit.
export const HEALTH_TIMEOUT_MS = 6000;
export const READ_TIMEOUT_MS = 10000;
export const WRITE_TIMEOUT_MS = 20000;
export const UPLOAD_TIMEOUT_MS = 60000;

export const MESSAGES_KEPT = 200;
export const MESSAGE_MAX = 1000;
export const CONTACTS_SHOWN = 50;

// Photos are made smaller and saved as JPG, because the server does not accept the iPhone's HEIC photos.
export const PHOTO_MAX_SIDE = 1600;
export const PHOTO_QUALITY = 0.7;
