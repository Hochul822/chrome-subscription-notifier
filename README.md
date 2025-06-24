# Chrome Subscription Notifier

A Chrome extension that helps you manage and get notified about your subscription billing dates.

## Features

- **Multi-language Support**: Korean and English interface based on browser language
- **Popular Service Presets**: Quick setup for popular services like Netflix, YouTube Premium, Coupang Wow, TVing, Wave, and Naver Membership with brand logos
- **Custom Subscriptions**: Add any subscription service with custom billing dates
- **Flexible Billing Cycles**: Support for monthly, 30-day, and yearly billing cycles  
- **Customizable Reminders**: Set reminders for 1, 3, 5, or custom number of days before billing
- **Smart Notifications**: Localized browser notifications with billing date information
- **Auto-rescheduling**: Automatically schedules next billing cycle notifications

## Installation

1. Clone or download this repository
2. Open Chrome and go to `chrome://extensions/`
3. Enable "Developer mode"
4. Click "Load unpacked" and select this directory
5. The extension will appear in your browser toolbar

## Usage

1. Click the extension icon in your browser toolbar
2. Choose from popular services or add a custom subscription
3. Set your billing date and cycle
4. Select reminder preferences (1, 3, 5, or custom days before)
5. Click "Add Subscription"
6. Receive localized notifications before your billing dates

## Language Support

The extension automatically detects your browser language and displays the interface in:
- **English** (default)
- **Korean** (한국어)

To test different languages:
1. Change Chrome's language in Settings > Advanced > Languages
2. Restart Chrome
3. Reload the extension

## File Structure

- `manifest.json` - Extension configuration with i18n support
- `popup.html/css` - Extension popup interface with localization
- `popup.js` - Popup functionality and subscription management
- `background.js` - Service worker for notifications and scheduling  
- `icons/` - Extension icons in various sizes
- `_locales/` - Internationalization files
  - `en/messages.json` - English translations
  - `ko/messages.json` - Korean translations

## Permissions

- `storage` - Store subscription data locally
- `notifications` - Show billing reminders
- `alarms` - Schedule future notifications

## Future Mobile App Support

The codebase is designed with future mobile app development in mind:
- Clean separation of concerns
- Modular JavaScript architecture
- Storage abstraction ready for different platforms
- Can be adapted for React Native or Flutter