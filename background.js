// SERVICE WORKER PERSISTENCE FIX - Critical for Chrome extensions
console.log('🔄 Service Worker Started/Restarted at:', new Date().toLocaleString());

// CRITICAL: Service workers can be terminated and restarted
// We must re-establish event listeners every time the service worker starts

// Re-establish the alarm listener immediately when service worker starts
chrome.alarms.onAlarm.addListener(async (alarm) => {
  console.log('🚨 ALARM FIRED:', alarm.name, 'at', new Date().toLocaleString());
  console.log('🔍 Alarm details:', {
    name: alarm.name,
    scheduledTime: new Date(alarm.scheduledTime),
    periodInMinutes: alarm.periodInMinutes
  });
  
  const backgroundService = new BackgroundService();
  
  // Handle daily billing check
  if (alarm.name === 'daily_billing_check') {
    await backgroundService.checkDailyBillingDates();
  } else {
    await backgroundService.handleAlarm(alarm);
  }
  
  // CRITICAL: Check if alarm still exists after firing (debug check from working project)
  setTimeout(() => {
    chrome.alarms.get(alarm.name, (stillExists) => {
      if (stillExists) {
        console.log('✅ Alarm still exists after firing, next fire:', new Date(stillExists.scheduledTime));
      } else {
        console.log('❌ ALARM GONE after firing! This might be the bug!');
      }
    });
  }, 1000);
});

// Set up idle state listener for wake-from-sleep detection
chrome.idle.onStateChanged.addListener(async (newState) => {
  console.log('🔄 Idle state changed to:', newState);
  
  if (newState === 'active') {
    // Computer woke up or became active - check if we missed any daily checks
    const backgroundService = new BackgroundService();
    await backgroundService.checkMissedDailyChecks();
  }
});

class BackgroundService {
  constructor() {
    this.init();
  }

  init() {
    this.setupInstallListener();
    this.setupStorageListener();
    this.setupDailyBillingCheck();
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
      await this.showTestNotification(alarm.name);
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
        title: title,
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
        console.log(`Scheduling notifications for next billing cycle: ${nextBillingDate.toISOString()}`);

        // Clear existing alarms for this subscription before scheduling new ones
        await this.clearAlarmsForSubscription(subscription.id);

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
    console.log(`🔔 Scheduling notifications for subscription: ${subscription.name} (ID: ${subscription.id})`);
    console.log(`📅 Next billing date: ${subscription.nextBillingDate}`);
    console.log(`⏰ Reminder days: ${subscription.reminderDays}`);

    for (const reminderDays of subscription.reminderDays) {
      const reminderDate = new Date(subscription.nextBillingDate);
      reminderDate.setDate(reminderDate.getDate() - reminderDays);

      console.log(`📝 Processing reminder for ${reminderDays} days before:`);
      console.log(`   - Reminder date: ${reminderDate.toISOString()}`);
      console.log(`   - Current time: ${now.toISOString()}`);
      console.log(`   - Is future: ${reminderDate > now}`);

      if (reminderDate > now) {
        const alarmName = `${subscription.id}_${reminderDays}`;
        try {
          await chrome.alarms.create(alarmName, {
            when: reminderDate.getTime()
          });
          console.log(`✅ Scheduled alarm ${alarmName} for ${reminderDate.toISOString()}`);
          
          // Verify alarm was created (critical debugging step)
          setTimeout(() => {
            chrome.alarms.get(alarmName, (alarm) => {
              if (alarm) {
                console.log(`🔍 Alarm verified: ${alarmName}`, {
                  scheduledTime: new Date(alarm.scheduledTime),
                  minutesFromNow: Math.round((alarm.scheduledTime - Date.now()) / 60000)
                });
              } else {
                console.error(`❌ Alarm verification failed: ${alarmName} - NOT FOUND!`);
              }
            });
          }, 500);
          
        } catch (error) {
          console.error(`❌ Failed to schedule alarm ${alarmName}:`, error);
        }
      } else {
        console.log(`⚠️  Skipping past reminder date for ${reminderDays} days before`);
      }
    }
  }

  async clearAlarmsForSubscription(subscriptionId) {
    try {
      const alarms = await chrome.alarms.getAll();
      const subscriptionAlarms = alarms.filter(alarm =>
        alarm.name.startsWith(`${subscriptionId}_`)
      );

      for (const alarm of subscriptionAlarms) {
        await chrome.alarms.clear(alarm.name);
        console.log(`Cleared alarm: ${alarm.name}`);
      }
    } catch (error) {
      console.error('Failed to clear alarms for subscription:', subscriptionId, error);
    }
  }

  async showTestNotification(alarmName = 'test_unknown') {
    console.log('showTestNotification called for alarm:', alarmName);
    
    let title = chrome.i18n.getMessage('testNotificationTitle') || 'Test Notification';
    let message = chrome.i18n.getMessage('testNotificationMessage') || 'This is a test notification from Subscription Notifier!';

    // Check if this is a test_when alarm and provide more specific information
    if (alarmName.startsWith('test_when_')) {
      const parts = alarmName.split('_');
      if (parts.length >= 3) {
        const delayInfo = parts[2]; // e.g., "1min", "3hour"
        title = `Test When Alarm - ${delayInfo}`;
        message = `This test alarm was scheduled using the 'when' property with delay: ${delayInfo}\n\nTriggered at: ${new Date().toLocaleString()}`;
      }
    }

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

  async setupDailyBillingCheck() {
    console.log('📅 Setting up daily billing check...');
    
    // Clear existing daily check alarm
    await chrome.alarms.clear('daily_billing_check');
    
    // Schedule daily check at 9 AM
    const now = new Date();
    const nextCheck = new Date();
    nextCheck.setHours(9, 0, 0, 0); // 9:00 AM
    
    // If it's already past 9 AM today, schedule for tomorrow
    if (nextCheck <= now) {
      nextCheck.setDate(nextCheck.getDate() + 1);
    }
    
    await chrome.alarms.create('daily_billing_check', {
      when: nextCheck.getTime(),
      periodInMinutes: 24 * 60 // Repeat every 24 hours
    });
    
    console.log(`📅 Daily billing check scheduled for: ${nextCheck.toLocaleString()}`);
    
    // Store last check time
    await chrome.storage.local.set({ lastDailyCheck: now.toISOString() });
  }

  async checkDailyBillingDates() {
    console.log('📊 Running daily billing date check...');
    
    try {
      const result = await chrome.storage.local.get(['subscriptions']);
      const subscriptions = result.subscriptions || [];
      
      const today = new Date();
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      
      // Reset times for accurate date comparison
      today.setHours(0, 0, 0, 0);
      tomorrow.setHours(0, 0, 0, 0);
      
      const upcomingBills = [];
      
      for (const subscription of subscriptions) {
        const billingDate = new Date(subscription.nextBillingDate);
        billingDate.setHours(0, 0, 0, 0);
        
        // Check if billing is tomorrow
        if (billingDate.getTime() === tomorrow.getTime()) {
          upcomingBills.push(subscription);
        }
      }
      
      if (upcomingBills.length > 0) {
        await this.sendDailyBillingNotification(upcomingBills);
      }
      
      // Update last check time
      await chrome.storage.local.set({ lastDailyCheck: new Date().toISOString() });
      
      console.log(`📊 Daily check complete. Found ${upcomingBills.length} upcoming bills.`);
      
    } catch (error) {
      console.error('Failed to run daily billing check:', error);
    }
  }

  async checkMissedDailyChecks() {
    console.log('🔍 Checking for missed daily checks...');
    
    try {
      const result = await chrome.storage.local.get(['lastDailyCheck']);
      const lastCheck = result.lastDailyCheck ? new Date(result.lastDailyCheck) : null;
      const now = new Date();
      
      if (!lastCheck) {
        console.log('No previous daily check found, running check now...');
        await this.checkDailyBillingDates();
        return;
      }
      
      // Check if last check was more than 20 hours ago (accounting for timezone changes)
      const hoursSinceLastCheck = (now.getTime() - lastCheck.getTime()) / (1000 * 60 * 60);
      
      if (hoursSinceLastCheck > 20) {
        console.log(`Last check was ${Math.round(hoursSinceLastCheck)} hours ago, running missed check...`);
        await this.checkDailyBillingDates();
      } else {
        console.log(`Last check was ${Math.round(hoursSinceLastCheck)} hours ago, no missed check needed.`);
      }
      
    } catch (error) {
      console.error('Failed to check for missed daily checks:', error);
    }
  }

  async sendDailyBillingNotification(upcomingBills) {
    console.log('📢 Sending daily billing notification for', upcomingBills.length, 'subscriptions');
    
    try {
      let title, message;
      
      if (upcomingBills.length === 1) {
        const subscription = upcomingBills[0];
        title = chrome.i18n.getMessage('upcomingBillTitle') || 'Subscription Bill Tomorrow';
        message = chrome.i18n.getMessage('upcomingBillSingle', [subscription.name]) || 
                 `${subscription.name} will be billed tomorrow!`;
      } else {
        title = chrome.i18n.getMessage('upcomingBillsTitle') || 'Multiple Bills Tomorrow';
        const serviceNames = upcomingBills.map(sub => sub.name).join(', ');
        message = chrome.i18n.getMessage('upcomingBillMultiple', [upcomingBills.length.toString(), serviceNames]) || 
                 `${upcomingBills.length} subscriptions will be billed tomorrow: ${serviceNames}`;
      }
      
      await chrome.notifications.create(`daily_billing_${Date.now()}`, {
        type: 'basic',
        iconUrl: chrome.runtime.getURL('icons/icon48.png'),
        title: title,
        message: message,
        priority: 2
      });
      
      console.log('📢 Daily billing notification sent successfully');
      
    } catch (error) {
      console.error('Failed to send daily billing notification:', error);
    }
  }

  async testAlarmScheduling() {
    console.log('🧪 Testing alarm scheduling system...');
    
    try {
      // Get current subscriptions
      const result = await chrome.storage.local.get(['subscriptions']);
      const subscriptions = result.subscriptions || [];
      
      console.log(`📋 Found ${subscriptions.length} subscriptions to test`);
      
      if (subscriptions.length === 0) {
        console.log('⚠️  No subscriptions found for testing');
        return;
      }
      
      // Test scheduling for each subscription
      for (const subscription of subscriptions) {
        console.log(`🔍 Testing subscription: ${subscription.name}`);
        await this.scheduleNotificationsForSubscription(subscription);
      }
      
      // Show all active alarms
      const alarms = await chrome.alarms.getAll();
      console.log(`📊 Total active alarms after test: ${alarms.length}`);
      alarms.forEach(alarm => {
        const nextFire = new Date(alarm.scheduledTime);
        const minutesFromNow = Math.round((alarm.scheduledTime - Date.now()) / 60000);
        console.log(`  🔔 ${alarm.name}: ${nextFire.toLocaleString()} (in ${minutesFromNow} minutes)`);
      });
      
    } catch (error) {
      console.error('❌ Test alarm scheduling failed:', error);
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

// Handle messages from popup
chrome.runtime.onMessage.addListener(async (message, sender, sendResponse) => {
  console.log('📩 Message received:', message);
  
  if (message.action === 'testDailyCheck') {
    const backgroundService = new BackgroundService();
    await backgroundService.checkDailyBillingDates();
    sendResponse({ success: true });
  } else if (message.action === 'testAlarmScheduling') {
    const backgroundService = new BackgroundService();
    await backgroundService.testAlarmScheduling();
    sendResponse({ success: true });
  }
  
  return true; // Keep the message channel open for async response
});

// Initialize background service
const backgroundService = new BackgroundService();

// Monitor alarms every 30 seconds for debugging
setInterval(() => {
  chrome.alarms.getAll((alarms) => {
    console.log(`📊 Active alarms: ${alarms.length}`);
    alarms.forEach(alarm => {
      const nextFire = new Date(alarm.scheduledTime);
      const now = new Date();
      const minutesUntil = Math.round((nextFire - now) / 60000);
      console.log(`  📅 ${alarm.name}: fires in ${minutesUntil} minutes (${nextFire.toLocaleTimeString()})`);
    });
  });
}, 30000);