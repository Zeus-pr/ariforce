/**
 * Metro stand-in for `expo-application` when Expo Go has no ExpoApplication
 * native module. EAS builds resolve the real package (`EAS_BUILD` is set).
 */
'use strict';

const api = {
  nativeApplicationVersion: null,
  nativeBuildVersion: null,
  applicationName: 'AriForce',
  applicationId: null,
  getAndroidId() {
    return null;
  },
  getInstallReferrerAsync() {
    return Promise.resolve(null);
  },
  getIosIdForVendorAsync() {
    return Promise.resolve(null);
  },
  getApplicationReleaseTypeAsync() {
    return Promise.resolve(null);
  },
  getStoreEnvironmentAsync() {
    return Promise.resolve(null);
  },
  getPushNotificationServiceEnvironmentAsync() {
    return Promise.resolve(null);
  },
  getInstallationTimeAsync() {
    return Promise.resolve(null);
  },
  getLastUpdateTimeAsync() {
    return Promise.resolve(null);
  },
};

module.exports = api;
module.exports.default = api;
