import {
  AdMob,
  AdmobConsentStatus,
  BannerAdPosition,
  BannerAdSize,
} from '@capacitor-community/admob';

const TEST_BANNER_AD_UNIT_ID = 'ca-app-pub-3940256099942544/9214589741';
const TEST_INTERSTITIAL_AD_UNIT_ID = 'ca-app-pub-3940256099942544/1033173712';
const PRODUCTION_BANNER_AD_UNIT_ID = 'ca-app-pub-7095801339633962/3953647241';
const PRODUCTION_INTERSTITIAL_AD_UNIT_ID = 'ca-app-pub-7095801339633962/6200683391';
const IS_ADMOB_TEST_MODE = import.meta.env.MODE !== 'production';
const BANNER_AD_UNIT_ID = IS_ADMOB_TEST_MODE ? TEST_BANNER_AD_UNIT_ID : PRODUCTION_BANNER_AD_UNIT_ID;
const INTERSTITIAL_AD_UNIT_ID = IS_ADMOB_TEST_MODE ? TEST_INTERSTITIAL_AD_UNIT_ID : PRODUCTION_INTERSTITIAL_AD_UNIT_ID;

let initialization: Promise<void> | undefined;
let consentGathering: Promise<boolean> | undefined;
let privacyOptionsRequired = false;
const privacyOptionsListeners = new Set<(required: boolean) => void>();

/** Thrown when Google's consent tool (UMP) says ads may not be requested yet. */
export class AdConsentNotGrantedError extends Error {
  constructor() {
    super('Ad consent has not been granted, so no ads are requested.');
    this.name = 'AdConsentNotGrantedError';
  }
}

function setPrivacyOptionsRequired(required: boolean): void {
  if (privacyOptionsRequired === required) return;
  privacyOptionsRequired = required;
  privacyOptionsListeners.forEach((listener) => listener(required));
}

/**
 * Asks Google's User Messaging Platform whether consent is needed (EEA, UK,
 * Switzerland and other regulated regions) and shows the consent form when it is.
 * Resolves to whether ads may be requested.
 */
export function gatherAdConsent(): Promise<boolean> {
  consentGathering ??= (async () => {
    let info = await AdMob.requestConsentInfo();
    if (info.status === AdmobConsentStatus.REQUIRED && info.isConsentFormAvailable) {
      info = await AdMob.showConsentForm();
    }
    setPrivacyOptionsRequired(String(info.privacyOptionsRequirementStatus) === 'REQUIRED');
    return info.canRequestAds;
  })().catch((error: unknown) => {
    consentGathering = undefined;
    throw error;
  });
  return consentGathering;
}

/** Whether the app must offer a way to change ad privacy choices (shown in Profile). */
export function isAdPrivacyOptionsRequired(): boolean {
  return privacyOptionsRequired;
}

export function subscribeAdPrivacyOptionsRequired(listener: (required: boolean) => void): () => void {
  privacyOptionsListeners.add(listener);
  return () => { privacyOptionsListeners.delete(listener); };
}

/** Re-opens Google's consent form so the user can change their ad choices. */
export async function showAdPrivacyOptions(): Promise<void> {
  await AdMob.showPrivacyOptionsForm();
  consentGathering = undefined;
  await gatherAdConsent().catch(() => false);
}
let bannerOperation: Promise<void> = Promise.resolve();

function enqueueBannerOperation(operation: () => Promise<void>): Promise<void> {
  const result = bannerOperation.then(operation, operation);
  bannerOperation = result.catch(() => {});
  return result;
}

export function initializeAdMob(): Promise<void> {
  initialization ??= (async () => {
    const canRequestAds = await gatherAdConsent();
    if (!canRequestAds) throw new AdConsentNotGrantedError();
    await AdMob.initialize({ initializeForTesting: IS_ADMOB_TEST_MODE });
  })().catch((error: unknown) => {
    initialization = undefined;
    throw error;
  });
  return initialization;
}

export function showBanner(): Promise<void> {
  return enqueueBannerOperation(async () => {
    await initializeAdMob();
    await AdMob.showBanner({
      adId: BANNER_AD_UNIT_ID,
      adSize: BannerAdSize.BANNER,
      position: BannerAdPosition.TOP_CENTER,
      isTesting: IS_ADMOB_TEST_MODE,
    });
  });
}

export function removeBanner(): Promise<void> {
  return enqueueBannerOperation(() => AdMob.removeBanner());
}

export async function prepareInterstitial(): Promise<void> {
  await initializeAdMob();
  await AdMob.prepareInterstitial({
    adId: INTERSTITIAL_AD_UNIT_ID,
    isTesting: IS_ADMOB_TEST_MODE,
  });
}

export function showInterstitial(): Promise<void> {
  return AdMob.showInterstitial({ adId: INTERSTITIAL_AD_UNIT_ID });
}
