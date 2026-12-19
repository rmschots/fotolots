import { ContactPage } from '../../shared/page';

export type ContactLink = {
  text: string;
  href: string;
  icon: string;
  external: boolean;
};

export function contactLinks(contact: ContactPage): ContactLink[] {
  const links: ContactLink[] = [];
  if (contact.phone) {
    const number = internationalNumber(contact.phone);
    links.push({text: contact.phone, href: `tel:+${number}`, icon: 'call', external: false});
    links.push({text: 'WhatsApp', href: `https://wa.me/${number}`, icon: 'chat', external: true});
  }
  if (contact.email) {
    links.push({text: contact.email, href: `mailto:${contact.email}`, icon: 'mail', external: false});
  }
  if (contact.instagram) {
    const handle = contact.instagram.replace(/^@/, '');
    links.push({text: `@${handle}`, href: `https://www.instagram.com/${handle}/`, icon: 'photo_camera', external: true});
  }
  return links;
}

// "0473 59 22 21" -> "32473592221": numbers without a country code are taken to be Belgian
function internationalNumber(phone: string): string {
  const digits = phone.replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) return digits.slice(1);
  if (digits.startsWith('00')) return digits.slice(2);
  if (digits.startsWith('0')) return `32${digits.slice(1)}`;
  return digits;
}
