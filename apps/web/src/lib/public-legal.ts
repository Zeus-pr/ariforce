export const COMPANY = 'ARIGHNA PHARMA PVT. LTD.';
export const ADDRESS =
  'PL-5-B, 11/1, Sector 1, New Panvel (West), Mumbai, Maharashtra – 410206, India';
export const SUPPORT_EMAIL = 'support@arighnapharma.com';

export type NoticeSection = {
  id: string;
  heading: string;
  paragraphs: string[];
};

export const PRIVACY_SECTIONS: NoticeSection[] = [
  {
    id: 'who',
    heading: '1. Who this notice applies to',
    paragraphs: [
      'It applies to people the Company authorises to use AriForce, and to the business-contact details those users record while doing Company work, such as a doctor, chemist or stockist name and professional details.',
      'AriForce is not a patient-care system. Do not enter a patient’s medical record or other information that identifies a patient.',
    ],
  },
  {
    id: 'collect',
    heading: '2. Information we collect',
    paragraphs: [
      'Account. Name, work email, employee code, designation, role, reporting line, territory and company.',
      'Sign-in. One-time codes, the session kept on the device, and the time of sign-in.',
      'Work you submit. Daily call reports, tour plans, attendance, leave, expenses, receipt images, remarks, and the products, samples and orders on a call.',
      'Location, when you use a feature that needs it. Coordinates, accuracy, time, and distance from a saved outlet pin. A reading is taken when you punch in, punch out, check in at an outlet, or open a presentation. AriForce does not keep a continuous background trail of where you go.',
      'Device. Model, operating system, app version, an identifier used to enrol the phone, a notification token if you allow notifications, and a flag if the location reading is reported as a mock location.',
      'The time the app opens, and which screen you are on, goes to Expo so we can see whether a release is slow. It is not sold and it is not used for advertising.',
      'Technical records. Timestamps, the history of saves and approvals, and the network information our servers receive with a request.',
    ],
  },
  {
    id: 'why',
    heading: '3. Why we use it',
    paragraphs: [
      'To run AriForce, confirm field activity and attendance, process tour plans, leave and expenses, show work to the managers responsible for you, keep accounts secure, investigate misuse, answer support requests, and meet legal, tax and audit duties.',
      'We do not sell personal data. We do not use it for advertising.',
    ],
  },
  {
    id: 'who-sees',
    heading: '4. Who can see it',
    paragraphs: [
      'People in your reporting line, and administrators, can see the screens their role allows. A person outside that line does not get your reports.',
      'Companies that host the application and its database, and the service that delivers notifications to your phone, process data only so AriForce can run.',
      'If you tap a map pin, your phone opens that pin in the maps app on the device. That app is a separate service.',
    ],
  },
  {
    id: 'keep',
    heading: '5. How long we keep it',
    paragraphs: [
      'We keep records while your authorisation lasts, and afterwards for the period needed for operations, employment, audit, tax, security and legal claims. Periods differ by record. When a record is no longer needed, we delete it or restrict access to it.',
    ],
  },
  {
    id: 'security',
    heading: '6. Security',
    paragraphs: [
      'Access follows role. The session stays on the device. An enrolled device is checked at sign-in. Report a lost phone, or a suspected compromise, to your reporting manager and to the address below.',
    ],
  },
  {
    id: 'requests',
    heading: '7. Your requests',
    paragraphs: [
      `You may ask what we hold about you, ask for a correction, or raise a grievance about AriForce data. Email ${SUPPORT_EMAIL}. Do not put sensitive personal information in an ordinary email unless we ask for it on a secure channel.`,
      'Where the Digital Personal Data Protection Act, 2023 gives you a right, we handle the request as that law requires. Records the law or your work with the Company requires us to keep are not deleted on request.',
      'To ask for the login itself to be closed, use the account deletion page. An administrator-created login and a login you requested yourself both use that page.',
    ],
  },
  {
    id: 'changes',
    heading: '8. Changes',
    paragraphs: [
      'If this notice changes in a way that needs a fresh reading, AriForce asks you to read it and agree again before you continue.',
    ],
  },
  {
    id: 'contact',
    heading: '9. Contact',
    paragraphs: [COMPANY, 'AriForce support', `Email: ${SUPPORT_EMAIL}`, `Address: ${ADDRESS}`],
  },
];

export const DELETION_SECTIONS: NoticeSection[] = [
  {
    id: 'ask',
    heading: 'How to ask',
    paragraphs: [
      `Email ${SUPPORT_EMAIL} from the work address on the account. Write that you want the AriForce account deleted, and the name on it. We answer on that address.`,
      'Do not put a patient’s record, a password, or a one-time code in the email.',
      'This is the same path for a login an administrator created and for a login you requested yourself. The phone app does not create accounts.',
    ],
  },
  {
    id: 'kept',
    heading: 'What we keep',
    paragraphs: [
      `Closing the login removes your access. Work records the law requires ${COMPANY} to keep are retained. That includes call reports, attendance, leave, expenses, and the tax records those support, for the period the law sets.`,
      'The privacy notice explains what else is held, and for how long.',
    ],
  },
  {
    id: 'contact',
    heading: 'Contact',
    paragraphs: [COMPANY, 'AriForce support', `Email: ${SUPPORT_EMAIL}`, `Address: ${ADDRESS}`],
  },
];
