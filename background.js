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
        iconUrl: 'icons/icon48.svg',
        title,
        message: `${message}\n${billingDateText}`,
        priority: 1,
        requireInteraction: true,
        buttons: [
          { title: chrome.i18n.getMessage('viewSubscriptions') },
          { title: chrome.i18n.getMessage('dismiss') }
        ]
      });
    } catch (error) {
      console.error('Failed to show notification:', error);
    }
  }

  async scheduleNextBilling(subscription) {
    const currentBillingDate = new Date(subscription.nextBillingDate);
    let nextBillingDate;

    switch (subscription.billingCycle) {
      case 'monthly':
        nextBillingDate = new Date(currentBillingDate);
        nextBillingDate.setMonth(nextBillingDate.getMonth() + 1);
        break;
      case '30days':
        nextBillingDate = new Date(currentBillingDate);
        nextBillingDate.setDate(nextBillingDate.getDate() + 30);
        break;
      case 'yearly':
        nextBillingDate = new Date(currentBillingDate);
        nextBillingDate.setFullYear(nextBillingDate.getFullYear() + 1);
        break;
      default:
        return;
    }

    const today = new Date();
    if (currentBillingDate <= today) {
      try {
        const result = await chrome.storage.local.get(['subscriptions']);
        const subscriptions = result.subscriptions || [];
        
        const updatedSubscriptions = subscriptions.map(sub => {
          if (sub.id === subscription.id) {
            return {
              ...sub,
              nextBillingDate: nextBillingDate,
              updatedAt: new Date()
            };
          }
          return sub;
        });

        await chrome.storage.local.set({ subscriptions: updatedSubscriptions });
        await this.scheduleNotificationsForSubscription({
          ...subscription,
          nextBillingDate: nextBillingDate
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