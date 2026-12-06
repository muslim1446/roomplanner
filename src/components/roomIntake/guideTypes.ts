import type { CustomRoomProjectConfig } from '../../types/roomConfig';
import type { FeasibilityAudit } from '../../utils/universalPhysics';

export type GuideStep = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export const LAST_STEP: GuideStep = 8;

export const STEP_META: { short: string; question: string; subtitle: string }[] = [
  {
    short: 'Floor',
    question: 'What is on the floor, and how should we measure it?',
    subtitle:
      'Choose the real floor finish first. We adapt the next question to tile, plank, mat, or concrete instead of assuming a tile size.',
  },
  {
    short: 'Room shell',
    question: 'How big is the room, and which walls are exposed?',
    subtitle:
      'Enter the clear internal measurements. We also ask which walls face outside rain or a wet room, because that changes where books and bedding should go.',
  },
  {
    short: 'Doors',
    question: 'Where does each door open into the room?',
    subtitle:
      'A door is not just a gap in the wall. We record the leaf width, height, hinge side, swing direction, and whether it brings bathroom moisture with it.',
  },
  {
    short: 'Windows',
    question: 'Where do daylight and fresh air actually enter?',
    subtitle:
      'Window position, sill height, opening type, and rain exposure let us protect low furniture and calculate honest daylight and ventilation.',
  },
  {
    short: 'Power & air',
    question: 'Where are the sockets, fans, AC units, and columns?',
    subtitle:
      'These fixed objects decide where a desk cable can reach, where airflow lands, and where furniture physically cannot go.',
  },
  {
    short: 'Climate & people',
    question: 'Who sleeps here, and what is the local climate like?',
    subtitle:
      'This sets moisture limits, walkway width, and whether both sides of the bed must stay usable. Nothing is assumed for you.',
  },
  {
    short: 'Beds',
    question: 'Which bed or beds go in this room?',
    subtitle:
      'Start from an international mattress standard or enter a custom bed. Every dimension remains editable, including clearance and bedding style.',
  },
  {
    short: 'Furniture',
    question: 'What else needs to fit, and what does each piece need?',
    subtitle:
      'Record width, depth, height, front clearance, wall preference, power cord reach, moisture sensitivity, daylight needs, and under-window fit.',
  },
  {
    short: 'Review',
    question: 'Ready to test the room against real geometry?',
    subtitle:
      'We check every answer before solving. If something is missing, we name it plainly instead of quietly inventing a value.',
  },
];

export interface StepProps {
  draft: CustomRoomProjectConfig;
  tileCm: number;
  audit: FeasibilityAudit;
  update: (updater: (prev: CustomRoomProjectConfig) => CustomRoomProjectConfig) => void;
  notify: (message: string) => void;
  goToStep: (step: GuideStep) => void;
}
