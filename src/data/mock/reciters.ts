import type { Reciter } from '../../types/content';

/**
 * Reciter directory.
 *
 * `audioAvailable` reflects whether a verified ayah-level edition exists in
 * `src/features/audio/audioSource.ts`. Saad Al-Ghamdi has no verified source and
 * is disabled in the picker rather than silently pointed at another reciter.
 */
export const MOCK_RECITERS: Reciter[] = [
  {
    id: 'alafasy',
    name: 'Mishary Rashid Alafasy',
    style: 'முரத்தல்',
    audioAvailable: true,
  },
  {
    id: 'abdul-basit',
    name: 'Abdul Basit Abdus Samad',
    style: 'முரத்தல்',
    audioAvailable: true,
  },
  {
    id: 'sudais',
    name: 'Abdul Rahman Al-Sudais',
    style: 'முரத்தல்',
    audioAvailable: true,
  },
  {
    id: 'maher',
    name: 'Maher Al-Muaiqly',
    style: 'முரத்தல்',
    audioAvailable: true,
  },
  {
    id: 'ghamdi',
    name: 'Saad Al-Ghamdi',
    style: 'முரத்தல்',
    audioAvailable: false,
  },
  {
    id: 'shuraim',
    name: 'Saud Al-Shuraim',
    style: 'முரத்தல்',
    audioAvailable: true,
  },
  {
    id: 'husary',
    name: 'Mahmoud Khalil Al-Husary',
    style: 'முரத்தல்',
    audioAvailable: true,
  },
  {
    id: 'minshawi',
    name: 'Muhammad Siddiq Al-Minshawi',
    style: 'முரத்தல்',
    audioAvailable: true,
  },
];

export const DEFAULT_RECITER_ID = 'alafasy';
