/**
 * The address of the API. Built with an empty NEXT_PUBLIC_API_URL, as the published image is, the app calls the address
 * it was opened from: the same image then works on any domain, behind a proxy that sends /api and /kanbanhub to the API.
 */
export const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8080';
