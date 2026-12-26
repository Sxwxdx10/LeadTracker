import { createWorker, OEM } from 'tesseract.js';
import { t } from '@/lib/i18nScreens';
import { normalizePhoneNumber, parseLeadText } from '@/lib/leadText';
import type { CapturedLead } from '@/types/lead';

export interface ScreenshotReading {
  lead: CapturedLead;
  text: string;
  /** How sure the reader is of the text, from 0 to 1. It does not say that each word is in the right field. */
  confidence: number;
}

/** A read that makes no progress for this long has failed, such as when the network stops during a download */
const STALLED_AFTER_MS = 60_000;

/**
 * Read the text of an image in the browser, then find the lead in it
 */
export async function extractLeadFromImage(file: File, onProgress?: (progress: number) => void): Promise<ScreenshotReading> {
  let fail: (reason: unknown) => void = () => {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Tesseract never settles when a language cannot be loaded: it only calls errorHandler
  const failure = new Promise<never>((_, reject) => { fail = reject; });
  const waitForProgress = () => {
    clearTimeout(timer);
    timer = setTimeout(() => fail(new Error('The reader makes no progress')), STALLED_AFTER_MS);
  };

  waitForProgress();
  // The app serves these files itself: see scripts/copy-ocr-files.js
  const starting = createWorker('eng+fra', OEM.LSTM_ONLY, {
    workerPath: '/ocr/worker.min.js',
    workerBlobURL: false,
    corePath: '/ocr',
    langPath: '/ocr',
    logger: (message) => {
      waitForProgress();
      if (message.status === 'recognizing text') onProgress?.(message.progress);
    },
    errorHandler: (error) => fail(error),
  });

  try {
    const { data } = await Promise.race([starting.then((worker) => worker.recognize(file)), failure]);
    const text = data.text.trim();
    return { lead: parseLeadText(text), text, confidence: text ? data.confidence / 100 : 0 };
  } finally {
    clearTimeout(timer);
    void starting.then((worker) => worker.terminate(), () => {});
  }
}

/**
 * What is wrong with a captured lead, once the user changed it. Without a name or a company, there is no lead to save.
 */
export function validateCapturedLead(
  lead: CapturedLead
): string[] {
  const errors: string[] = [];
  const email = lead.email?.trim();
  const phoneNumber = lead.phoneNumber?.trim();

  if (![lead.firstName, lead.lastName, lead.company].some((name) => name?.trim())) {
    errors.push(t('leads.nomOuEntrepriseRequis'));
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.push(t('common.formatEmailInvalide'));
  }
  if (phoneNumber && !/^\+[1-9]\d{7,14}$/.test(normalizePhoneNumber(phoneNumber) || phoneNumber)) {
    errors.push(t('common.formatTelephoneInvalideFormatAttendu'));
  }

  return errors;
}
