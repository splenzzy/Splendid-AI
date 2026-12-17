export type SlashCommandCategory = 'media' | 'financial';

export interface ChatSlashCommandItem {
  id: string;
  command: string;
  aliases?: string[];
  usage: string;
  example: string;
  title: string;
  description: string;
  category: SlashCommandCategory;
}

export const CHAT_SLASH_COMMANDS: ChatSlashCommandItem[] = [
  {
    id: 'image',
    command: '/image',
    aliases: ['/img', '/imagine'],
    usage: '<prompt>',
    example: '/image minimalist glass architecture studio at dusk',
    title: 'Generate AI Image',
    description: 'Refine your prompt and generate high-resolution artwork inline.',
    category: 'media',
  },
  {
    id: 'ccgen',
    command: '/ccgen',
    usage: '[count 1-10] [json|xml|csv]',
    example: '/ccgen 5 json',
    title: 'Test Credit Card Generator',
    description: 'Generate 1–10 synthetic sandbox test cards in JSON, XML, or CSV.',
    category: 'financial',
  },
  {
    id: 'validatecc',
    command: '/validatecc',
    aliases: ['/ccval'],
    usage: '<card_number>',
    example: '/validatecc 4111111111111111',
    title: 'Card Luhn Validator',
    description: 'Validate a 12–19 digit card number using the Luhn checksum algorithm.',
    category: 'financial',
  },
  {
    id: 'bin',
    command: '/bin',
    usage: '<6-digit-bin>',
    example: '/bin 411111',
    title: 'BIN / IIN Lookup',
    description: 'Inspect card brand, issuing bank, card type, and country from a BIN.',
    category: 'financial',
  },
  {
    id: 'iban',
    command: '/iban',
    usage: '<iban>',
    example: '/iban GB82WEST12345698765432',
    title: 'IBAN Validator',
    description: 'Verify international bank account number (IBAN) format and country.',
    category: 'financial',
  },
];

/**
 * Returns matching slash commands when the prompt begins with `/` (without spaces yet),
 * or `null` when the slash command palette should not be active.
 */
export function matchSlashCommandMenu(input: string): ChatSlashCommandItem[] | null {
  if (typeof input !== 'string') return null;
  const match = input.match(/^\s*(\/[^\s\n]*)$/);
  if (!match) return null;

  const token = match[1].toLowerCase();
  if (token === '/') {
    return CHAT_SLASH_COMMANDS;
  }

  const query = token.slice(1);
  return CHAT_SLASH_COMMANDS.filter((item) => {
    const cmdMatch = item.command.slice(1).toLowerCase().includes(query);
    const aliasMatch = (item.aliases || []).some((a) =>
      a.slice(1).toLowerCase().includes(query)
    );
    const titleMatch = item.title.toLowerCase().includes(query);
    const descMatch = item.description.toLowerCase().includes(query);
    return cmdMatch || aliasMatch || titleMatch || descMatch;
  });
}
