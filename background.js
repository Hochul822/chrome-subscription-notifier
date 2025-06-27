class BackgroundService {
  constructor() {
    this.init();
  }

  init() {
    this.setupAlarmListener();
    this.setupInstallListener();
    this.setupStorageListener();
  }

  setupAlarmListener() {
    chrome.alarms.onAlarm.addListener(async (alarm) => {
      console.log('Alarm triggered, subscription notifier:', alarm.name, 'at', new Date().toISOString());

      await this.handleAlarm(alarm);
    });
  }

  setupInstallListener() {
    chrome.runtime.onInstalled.addListener(async (details) => {
      if (details.reason === 'install') {
        await this.initializeStorage();
      }
      await this.rescheduleAllNotifications();
    });
  }

  setupStorageListener() {
    chrome.storage.onChanged.addListener(async (changes, areaName) => {
      if (areaName === 'local' && changes.subscriptions) {
        await this.rescheduleAllNotifications();
      }
    });
  }

  async initializeStorage() {
    const defaultData = {
      subscriptions: [],
      settings: {
        enabled: true,
        soundEnabled: true
      }
    };

    try {
      await chrome.storage.local.set(defaultData);
    } catch (error) {
      console.error('Failed to initialize storage:', error);
    }
  }

  async handleAlarm(alarm) {
    console.log('Alarm triggered:', alarm.name, 'at', new Date());

    // Handle test alarms
    if (alarm.name.startsWith('test_')) {
      console.log('Handling test alarm:', alarm.name);
      await this.showTestNotification();
      return;
    }

    const alarmParts = alarm.name.split('_');
    if (alarmParts.length !== 2) return;

    const [subscriptionId, reminderDaysStr] = alarmParts;
    const reminderDays = parseInt(reminderDaysStr);

    try {
      const result = await chrome.storage.local.get(['subscriptions', 'settings']);
      const subscriptions = result.subscriptions || [];
      const settings = result.settings || { enabled: true, soundEnabled: true };

      if (!settings.enabled) return;

      const subscription = subscriptions.find(sub => sub.id === subscriptionId);
      if (!subscription) return;

      await this.showNotification(subscription, reminderDays);
      await this.scheduleNextBilling(subscription);
    } catch (error) {
      console.error('Failed to handle alarm:', error);
    }
  }

  async showNotification(subscription, reminderDays) {
    const title = chrome.i18n.getMessage('subscriptionReminder', [subscription.name]);
    const message = reminderDays === 1
      ? chrome.i18n.getMessage('billedTomorrow')
      : chrome.i18n.getMessage('billedInDays', [reminderDays.toString()]);

    const nextBilling = new Date(subscription.nextBillingDate);
    const currentLang = chrome.i18n.getUILanguage();

    let formattedDate;
    if (currentLang.startsWith('ko')) {
      formattedDate = nextBilling.toLocaleDateString('ko-KR', {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      });
    } else {
      formattedDate = nextBilling.toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric'
      });
    }

    const billingDateText = chrome.i18n.getMessage('billingDate', [formattedDate]);

    try {
      await chrome.notifications.create(`notification_${subscription.id}_${reminderDays}`, {
        type: 'basic',
        iconUrl: chrome.runtime.getURL('icons/icon48.png'),
        title,
        message: `${message}\n${billingDateText}`,
        priority: 1
      });
    } catch (error) {
      console.error('Failed to show notification:', error);
    }
  }

  async scheduleNextBilling(subscription) {
    let nextBillingDate = new Date(subscription.nextBillingDate);
    const today = new Date();
    let wasUpdated = false;

    // Keep advancing billing date until it's in the future
    while (nextBillingDate <= today) {
      switch (subscription.billingCycle) {
        case 'monthly':
          nextBillingDate.setMonth(nextBillingDate.getMonth() + 1);
          break;
        case '30days':
          nextBillingDate.setDate(nextBillingDate.getDate() + 30);
          break;
        case 'yearly':
          nextBillingDate.setFullYear(nextBillingDate.getFullYear() + 1);
          break;
        default:
          return;
      }
      wasUpdated = true;
    }

    if (wasUpdated) {
      try {
        const result = await chrome.storage.local.get(['subscriptions']);
        const subscriptions = result.subscriptions || [];

        const updatedSubscriptions = subscriptions.map(sub => {
          if (sub.id === subscription.id) {
            return {
              ...sub,
              nextBillingDate: nextBillingDate.toISOString(),
              updatedAt: new Date().toISOString()
            };
          }
          return sub;
        });

        await chrome.storage.local.set({ subscriptions: updatedSubscriptions });
        await this.scheduleNotificationsForSubscription({
          ...subscription,
          nextBillingDate: nextBillingDate.toISOString()
        });
      } catch (error) {
        console.error('Failed to update next billing date:', error);
      }
    }
  }

  async rescheduleAllNotifications() {
    try {
      await chrome.alarms.clearAll();

      const result = await chrome.storage.local.get(['subscriptions']);
      const subscriptions = result.subscriptions || [];

      for (const subscription of subscriptions) {
        await this.scheduleNotificationsForSubscription(subscription);
      }
    } catch (error) {
      console.error('Failed to reschedule notifications:', error);
    }
  }

  async scheduleNotificationsForSubscription(subscription) {
    const now = new Date();

    for (const reminderDays of subscription.reminderDays) {
      const reminderDate = new Date(subscription.nextBillingDate);
      reminderDate.setDate(reminderDate.getDate() - reminderDays);

      if (reminderDate > now) {
        const alarmName = `${subscription.id}_${reminderDays}`;
        try {
          await chrome.alarms.create(alarmName, {
            when: reminderDate.getTime()
          });
        } catch (error) {
          console.error(`Failed to schedule alarm ${alarmName}:`, error);
        }
      }
    }
  }

  async showTestNotification() {
    console.log('showTestNotification called');
    const title = chrome.i18n.getMessage('testNotificationTitle') || 'Test Notification';
    const message = chrome.i18n.getMessage('testNotificationMessage') || 'This is a test notification from Subscription Notifier!';

    try {
      console.log('Creating test notification with title:', title);
      let noti_id = `test_notification_${Date.now()}`;
      console.log('noti id', noti_id);

      await chrome.notifications.create(noti_id, {
        type: 'basic',
        iconUrl: chrome.runtime.getURL('icons/icon48.png'),
        title: title,
        message: message,
        priority: 1
      });
      console.log('Test notification created successfully');
    } catch (error) {
      console.error('Failed to show test notification:', error);
    }
  }
}

chrome.notifications.onButtonClicked.addListener((notificationId, buttonIndex) => {
  if (buttonIndex === 0) {
    chrome.action.openPopup();
  }
  chrome.notifications.clear(notificationId);
});

chrome.notifications.onClicked.addListener((notificationId) => {
  chrome.action.openPopup();
  chrome.notifications.clear(notificationId);
});

new BackgroundService();