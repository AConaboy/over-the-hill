// Site-wide details used in more than one place.

export const INSTAGRAM_HANDLE = "overthehill_fest";
export const INSTAGRAM_URL = `https://www.instagram.com/${INSTAGRAM_HANDLE}/`;

/** The message hosts copy from admin and send by WhatsApp, Instagram or
 * anything else, with the guest's own link. */
export function inviteMessage(name: string, link: string): string {
  const firstName = name.trim().split(/\s+/)[0] || "there";
  return `Hi ${firstName}! You're invited to Over the Hill, 13–15 August 2027 at Out to Grass. Here's your personal link to RSVP: ${link}`;
}

/** The message a guest copies from their page to send their plus one, with
 * the plus one's own link. */
export function plusOneMessage(name: string, inviterName: string, link: string): string {
  const firstName = name.trim().split(/\s+/)[0] || "there";
  const inviterFirstName = inviterName.trim().split(/\s+/)[0] || "A friend";
  return `Hi ${firstName}! ${inviterFirstName} has invited you to Over the Hill as their plus one, 13–15 August 2027 at Out to Grass. Here's your personal link to RSVP: ${link}`;
}
