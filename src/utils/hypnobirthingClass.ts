// Upcoming HypnoBirthing® group class — powers /hypnobirthing-class, the homepage
// banner, and the registration emails. For a new cohort, update the values below.

export type ClassLanguage = 'en' | 'es';

export const HYPNOBIRTHING_CLASS = {
  // Registration closes when the first class starts (Central Time).
  firstClassStartsAt: '2027-02-03T18:00:00-06:00',
  // Charged by card through Stripe too: these must match the class items in server/server.js
  fee: 350,
  deposit: 100,
  // Payment details are also written into email-templates/class-welcome.html
  zelle: {
    email: 'viomar.g@gmail.com',
    name: 'Viomar Güerere',
  },
  venmo: {
    handle: 'Viomar-Guerere',
    url: 'https://venmo.com/u/Viomar-Guerere',
  },
  schedule: {
    en: {
      cohort: 'February 2027',
      dates: 'Wednesdays, February 3 – March 3, 2027',
      time: '6:00 – 9:00 PM Central Time',
      firstClass: 'Wednesday, February 3',
    },
    es: {
      cohort: 'Febrero 2027',
      dates: 'Miércoles, del 3 de febrero al 3 de marzo de 2027',
      time: '6:00 – 9:00 p. m. (hora del centro)',
      firstClass: 'miércoles 3 de febrero',
    },
  },
} as const;

export const isClassRegistrationOpen = (now: Date = new Date()) =>
  now < new Date(HYPNOBIRTHING_CLASS.firstClassStartsAt);

export const toClassLanguage = (language: string | undefined): ClassLanguage =>
  language?.startsWith('es') ? 'es' : 'en';

// Display strings shared by the page, the banner, and the emails
export const getClassDetails = (language: ClassLanguage) => ({
  ...HYPNOBIRTHING_CLASS.schedule[language],
  fee: `$${HYPNOBIRTHING_CLASS.fee}`,
  deposit: `$${HYPNOBIRTHING_CLASS.deposit}`,
  balance: `$${HYPNOBIRTHING_CLASS.fee - HYPNOBIRTHING_CLASS.deposit}`,
});
