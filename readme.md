npx expo prebuild --platform ios --clean
npx expo run:ios --device
eas build --platform ios --profile production --local

iOS: eas build --profile preview --platform ios
Android: eas build --profile preview --platform android
Her ikisi: eas build --profile preview --platform all