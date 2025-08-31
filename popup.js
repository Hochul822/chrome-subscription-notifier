class SubscriptionManager {
  constructor() {
    this.subscriptions = [];
    this.popularServices = [
      { 
        name: 'Netflix', 
        defaultCycle: 'monthly',
        favicon: 'https://www.netflix.com/favicon.ico',
        color: '#E50914'
      },
      { 
        name: 'YouTube Premium', 
        defaultCycle: 'monthly',
        favicon: 'https://www.youtube.com/favicon.ico',
        color: '#FF0000'
      },
      { 
        name: 'Coupang Wow', 
        defaultCycle: 'monthly',
        favicon: 'https://www.coupang.com/favicon.ico',
        color: '#FF6B35'
      },
      { 
        name: 'TVing', 
        defaultCycle: 'monthly',
        favicon: 'https://www.tving.com/favicon.ico',
        color: '#FF6B35'
      },
      { 
        name: 'Wave', 
        defaultCycle: 'monthly',
        favicon: 'https://www.wavve.com/favicon.ico',
        color: '#1E3A8A'
      },
      { 
        name: 'Naver Membership', 
        defaultCycle: 'monthly',
        favicon: 'https://www.naver.com/favicon.ico',
        color: '#03C75A'
      }
    ];
    this.init();
  }

  async init() {
    this.initializeI18n();
    await this.loadSubscriptions();
    this.renderServiceButtons();
    this.setupEventListeners();
    this.renderSubscriptions();
  }

  initializeI18n() {
    // Replace text content for elements with data-i18n attribute
    document.querySelectorAll('[data-i18n]').forEach(element => {
      const messageKey = element.getAttribute('data-i18n');
      const message = chrome.i18n.getMessage(messageKey);
      if (message) {
        element.textContent = message;
      }
    });

    // Replace placeholder text for inputs
    document.querySelectorAll('[data-i18n-placeholder]').forEach(element => {
      const messageKey = element.getAttribute('data-i18n-placeholder');
      const message = chrome.i18n.getMessage(messageKey);
      if (message) {
        element.placeholder = message;
      }
    });

    // Replace title text for inputs
    document.querySelectorAll('[data-i18n-title]').forEach(element => {
      const messageKey = element.getAttribute('data-i18n-title');
      const message = chrome.i18n.getMessage(messageKey);
      if (message) {
        element.title = message;
      }
    });
  }

  async loadSubscriptions() {
    try {
      const result = await chrome.storage.local.get(['subscriptions']);
      this.subscriptions = (result.subscriptions || []).map(sub => {
        // Convert date strings back to Date objects
        const subscription = {
          ...sub,
          nextBillingDate: new Date(sub.nextBillingDate),
          createdAt: new Date(sub.createdAt),
          updatedAt: new Date(sub.updatedAt)
        };
        
        // Handle legacy subscriptions that don't have subscriptionDate
        if (sub.subscriptionDate) {
          subscription.subscriptionDate = new Date(sub.subscriptionDate);
        } else {
          // For legacy subscriptions, estimate subscription date by subtracting one billing cycle from next billing
          subscription.subscriptionDate = this.estimateSubscriptionDate(subscription.nextBillingDate, subscription.billingCycle);
        }
        
        return subscription;
      });
    } catch (error) {
      console.error('Failed to load subscriptions:', error);
      this.subscriptions = [];
    }
  }

  estimateSubscriptionDate(nextBillingDate, billingCycle) {
    const estimatedDate = new Date(nextBillingDate);
    
    switch (billingCycle) {
      case 'monthly':
        estimatedDate.setMonth(estimatedDate.getMonth() - 1);
        break;
      case '30days':
        estimatedDate.setDate(estimatedDate.getDate() - 30);
        break;
      case 'yearly':
        estimatedDate.setFullYear(estimatedDate.getFullYear() - 1);
        break;
    }
    
    return estimatedDate;
  }

  async saveSubscriptions() {
    try {
      // Ensure all dates are properly serialized
      const subscriptionsToSave = this.subscriptions.map(sub => ({
        ...sub,
        subscriptionDate: sub.subscriptionDate.toISOString(),
        nextBillingDate: sub.nextBillingDate.toISOString(),
        createdAt: sub.createdAt.toISOString(),
        updatedAt: sub.updatedAt.toISOString()
      }));
      
      await chrome.storage.local.set({ subscriptions: subscriptionsToSave });
    } catch (error) {
      console.error('Failed to save subscriptions:', error);
    }
  }

  async getSettings() {
    try {
      const result = await chrome.storage.local.get(['appSettings']);
      return result.appSettings || {};
    } catch (error) {
      console.error('Failed to get settings:', error);
      return {};
    }
  }

  async updateSettings(newSettings) {
    try {
      const currentSettings = await this.getSettings();
      const updatedSettings = { ...currentSettings, ...newSettings };
      await chrome.storage.local.set({ appSettings: updatedSettings });
    } catch (error) {
      console.error('Failed to update settings:', error);
    }
  }

  renderServiceButtons() {
    const container = document.getElementById('serviceButtons');
    if (!container) return;

    const buttonsHtml = this.popularServices.map(service => {
      return `
        <button class="service-btn" data-service="${service.name}" style="--service-color: ${service.color}">
          <img src="${service.favicon}" alt="${service.name}" class="service-icon" onerror="this.style.display='none'">
          <span class="service-name">${service.name}</span>
        </button>
      `;
    }).join('');

    container.innerHTML = buttonsHtml;

    // Add event listeners after buttons are created
    const serviceButtons = container.querySelectorAll('.service-btn');
    serviceButtons.forEach(button => {
      button.addEventListener('click', (e) => {
        // Use the button element itself, not the clicked target (which might be img or span)
        const serviceName = button.dataset.service;
        if (serviceName) {
          this.fillServiceData(serviceName);
        }
      });
    });
  }

  setupEventListeners() {
    // Set default date to today
    const subscriptionDateInput = document.getElementById('subscriptionDate');
    if (subscriptionDateInput) {
      const today = new Date().toISOString().split('T')[0];
      subscriptionDateInput.value = today; // Default to today
    }

    const customReminderCheckbox = document.getElementById('customReminder');
    const customReminderDays = document.getElementById('customReminderDays');
    
    customReminderCheckbox?.addEventListener('change', () => {
      customReminderDays.disabled = !customReminderCheckbox.checked;
      if (!customReminderCheckbox.checked) {
        customReminderDays.value = '';
      }
    });

    const addButton = document.getElementById('addSubscription');
    addButton?.addEventListener('click', () => this.addSubscription());

    const serviceNameInput = document.getElementById('serviceName');
    serviceNameInput?.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') {
        this.addSubscription();
      }
    });

    // Test notification buttons
    const testNowButton = document.getElementById('testNow');
    testNowButton?.addEventListener('click', () => this.sendTestNotification(0));

    const test1MinButton = document.getElementById('test1Min');
    test1MinButton?.addEventListener('click', () => this.sendTestNotification(1));

    const test10MinButton = document.getElementById('test10Min');
    test10MinButton?.addEventListener('click', () => this.sendTestNotification(10));

    const testDailyCheckButton = document.getElementById('testDailyCheck');
    testDailyCheckButton?.addEventListener('click', () => this.testDailyBillingCheck());

    const testAlarmSchedulingButton = document.getElementById('testAlarmScheduling');
    testAlarmSchedulingButton?.addEventListener('click', () => this.testAlarmScheduling());

  }

  fillServiceData(serviceName) {
    const serviceNameInput = document.getElementById('serviceName');
    const billingCycleSelect = document.getElementById('billingCycle');
    
    const service = this.popularServices.find(s => s.name === serviceName);
    if (service && serviceNameInput && billingCycleSelect) {
      serviceNameInput.value = service.name;
      billingCycleSelect.value = service.defaultCycle;
      
      // Set today's date as default subscription start date
      const today = new Date();
      const subscriptionDateInput = document.getElementById('subscriptionDate');
      if (subscriptionDateInput) {
        subscriptionDateInput.value = today.toISOString().split('T')[0];
      }
    }
  }

  calculateNextBillingDate(subscriptionDate, billingCycle) {
    const startDate = new Date(subscriptionDate);
    let nextBilling = new Date(startDate);
    
    // Simply add one billing period - no complex logic
    switch (billingCycle) {
      case 'monthly':
        nextBilling.setMonth(nextBilling.getMonth() + 1);
        break;
      case '30days':
        nextBilling.setDate(nextBilling.getDate() + 30);
        break;
      case 'yearly':
        nextBilling.setFullYear(nextBilling.getFullYear() + 1);
        break;
    }

    return nextBilling;
  }

  getReminderDays() {
    const reminderDays = [];
    const checkboxes = document.querySelectorAll('.reminder-checkboxes input[type="checkbox"]');
    
    checkboxes.forEach(checkbox => {
      const input = checkbox;
      if (input.checked && input.value) {
        if (input.id === 'customReminder') {
          const customDaysInput = document.getElementById('customReminderDays');
          const customDays = parseInt(customDaysInput.value);
          if (!isNaN(customDays) && customDays > 0) {
            reminderDays.push(customDays);
          }
        } else {
          reminderDays.push(parseInt(input.value));
        }
      }
    });

    return reminderDays.sort((a, b) => b - a);
  }

  async addSubscription() {
    const serviceNameInput = document.getElementById('serviceName');
    const subscriptionDateInput = document.getElementById('subscriptionDate');
    const billingCycleSelect = document.getElementById('billingCycle');

    const serviceName = serviceNameInput.value.trim();
    const subscriptionDateStr = subscriptionDateInput.value;
    const billingCycle = billingCycleSelect.value;
    const reminderDays = this.getReminderDays();

    if (!serviceName || !subscriptionDateStr) {
      alert(chrome.i18n.getMessage('fillServiceAndDate'));
      return;
    }

    if (reminderDays.length === 0) {
      alert(chrome.i18n.getMessage('selectReminder'));
      return;
    }

    // Parse subscription date
    const subscriptionDate = new Date(subscriptionDateStr);
    subscriptionDate.setHours(0, 0, 0, 0); // Reset to start of day for fair comparison

    // Validate that next billing date will be in the future
    const nextBillingDate = this.calculateNextBillingDate(subscriptionDateStr, billingCycle);
    const now = new Date();
    
    if (nextBillingDate <= now) {
      alert(chrome.i18n.getMessage('subscriptionDateTooOld'));
      return;
    }

    const newSubscription = {
      id: Date.now().toString(),
      name: serviceName,
      subscriptionDate: subscriptionDate,
      nextBillingDate: nextBillingDate,
      billingCycle,
      reminderDays,
      isPopular: this.popularServices.some(s => s.name === serviceName),
      createdAt: now,
      updatedAt: now
    };

    // Check if user has calendar integration enabled
    const settings = await this.getSettings();
    if (settings.askForCalendar !== false) {
      const addToCalendar = confirm(
        chrome.i18n.getMessage('addToCalendarPrompt', [serviceName]) || 
        `Do you want to add ${serviceName} billing date to Google Calendar?`
      );

      if (addToCalendar) {
        try {
          await this.addToGoogleCalendar(newSubscription);
          // Store successful calendar integration
          await this.updateSettings({ lastCalendarSync: new Date().toISOString() });
        } catch (error) {
          console.error('Failed to add to Google Calendar:', error);
          if (error.message.includes('User did not approve')) {
            alert(chrome.i18n.getMessage('calendarPermissionDenied') || 'Calendar permission was denied. You can try again later.');
          } else {
            alert(chrome.i18n.getMessage('calendarAddFailed') || 'Failed to add to Google Calendar. Please check your permissions.');
          }
        }
      }
    }

    this.subscriptions.push(newSubscription);
    await this.saveSubscriptions();
    
    // Let the background service handle scheduling via storage change event
    console.log('🔔 New subscription added, background service will handle scheduling');
    
    this.clearForm();
    this.renderSubscriptions();
  }

  clearForm() {
    document.getElementById('serviceName').value = '';
    document.getElementById('subscriptionDate').value = '';
    document.getElementById('billingCycle').value = 'monthly';
    
    const checkboxes = document.querySelectorAll('.reminder-checkboxes input[type="checkbox"]');
    checkboxes.forEach(checkbox => {
      checkbox.checked = false;
    });
    
    document.getElementById('customReminderDays').value = '';
    document.getElementById('customReminderDays').disabled = true;
  }

  async removeSubscription(id) {
    this.subscriptions = this.subscriptions.filter(sub => sub.id !== id);
    await this.saveSubscriptions();
    
    // Background service will handle clearing notifications via storage change event
    console.log('🗑️ Subscription removed, background service will handle cleanup');
    
    this.renderSubscriptions();
  }

  renderSubscriptions() {
    const container = document.getElementById('subscriptionsList');
    if (!container) return;

    if (this.subscriptions.length === 0) {
      container.innerHTML = `<div class="no-subscriptions">${chrome.i18n.getMessage('noSubscriptions')}</div>`;
      return;
    }

    const html = this.subscriptions
      .sort((a, b) => new Date(a.nextBillingDate).getTime() - new Date(b.nextBillingDate).getTime())
      .map(sub => this.createSubscriptionHTML(sub))
      .join('');

    container.innerHTML = html;

    const removeButtons = container.querySelectorAll('.remove-btn');
    removeButtons.forEach(button => {
      button.addEventListener('click', (e) => {
        const id = e.target.dataset.id;
        if (id) {
          this.removeSubscription(id);
        }
      });
    });
  }

  getNextValidBillingDate(subscription) {
    let nextBilling = new Date(subscription.nextBillingDate);
    const today = new Date();
    let wasUpdated = false;
    
    // Keep advancing billing date until it's in the future
    while (nextBilling <= today) {
      switch (subscription.billingCycle) {
        case 'monthly':
          nextBilling.setMonth(nextBilling.getMonth() + 1);
          break;
        case '30days':
          nextBilling.setDate(nextBilling.getDate() + 30);
          break;
        case 'yearly':
          nextBilling.setFullYear(nextBilling.getFullYear() + 1);
          break;
      }
      wasUpdated = true;
    }
    
    // If billing date was updated, save the new date
    if (wasUpdated) {
      this.updateSubscriptionBillingDate(subscription.id, nextBilling);
    }
    
    return nextBilling;
  }

  async updateSubscriptionBillingDate(subscriptionId, newBillingDate) {
    const subscriptionIndex = this.subscriptions.findIndex(sub => sub.id === subscriptionId);
    if (subscriptionIndex !== -1) {
      this.subscriptions[subscriptionIndex].nextBillingDate = newBillingDate;
      this.subscriptions[subscriptionIndex].updatedAt = new Date();
      await this.saveSubscriptions();
    }
  }

  createSubscriptionHTML(subscription) {
    const nextBilling = this.getNextValidBillingDate(subscription);
    const subscriptionDate = subscription.subscriptionDate ? new Date(subscription.subscriptionDate) : null;
    const today = new Date();
    const daysUntil = Math.ceil((nextBilling.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    
    const formatDate = (date) => {
      // Detect current language
      const currentLang = chrome.i18n.getUILanguage();
      
      if (currentLang.startsWith('ko')) {
        // Korean date format
        return date.toLocaleDateString('ko-KR', { 
          month: 'long', 
          day: 'numeric',
          year: date.getFullYear() !== today.getFullYear() ? 'numeric' : undefined
        });
      } else {
        // English date format
        return date.toLocaleDateString('en-US', { 
          month: 'short', 
          day: 'numeric',
          year: date.getFullYear() !== today.getFullYear() ? 'numeric' : undefined
        });
      }
    };

    const reminderText = subscription.reminderDays.length > 0 
      ? `${chrome.i18n.getMessage('reminders')}: ${subscription.reminderDays.sort((a, b) => a - b).join(', ')} ${chrome.i18n.getMessage('daysBefore')}`
      : chrome.i18n.getMessage('noRemindersSet');

    // Find matching service for favicon
    const service = this.popularServices.find(s => s.name === subscription.name);
    const favicon = service ? service.favicon : null;
    const color = service ? service.color : '#666';

    const faviconHtml = favicon 
      ? `<img src="${favicon}" alt="${subscription.name}" class="subscription-icon" onerror="this.style.display='none'">`
      : '';

    // Build subscription date line if available
    const subscriptionDateLine = subscriptionDate 
      ? `${chrome.i18n.getMessage('subscribedOn')}: ${formatDate(subscriptionDate)}<br>`
      : `${chrome.i18n.getMessage('subscribedOn')}: ${chrome.i18n.getMessage('unknown')}<br>`;

    return `
      <div class="subscription-item" style="--service-color: ${color}">
        <div class="subscription-info">
          <div class="subscription-name">
            ${faviconHtml}
            <span>${subscription.name}</span>
          </div>
          <div class="subscription-details">
            ${subscriptionDateLine}
            <strong>${chrome.i18n.getMessage('nextBilling')}: ${formatDate(nextBilling)} (${daysUntil} ${chrome.i18n.getMessage('days')})</strong><br>
            ${chrome.i18n.getMessage('cycle')}: ${this.getLocalizedBillingCycle(subscription.billingCycle)}<br>
            ${reminderText}
          </div>
        </div>
        <button class="remove-btn" data-id="${subscription.id}">${chrome.i18n.getMessage('removeButton')}</button>
      </div>
    `;
  }

  getLocalizedBillingCycle(cycle) {
    switch(cycle) {
      case 'monthly':
        return chrome.i18n.getMessage('billingCycleMonthly');
      case '30days':
        return chrome.i18n.getMessage('billingCycle30Days');
      case 'yearly':
        return chrome.i18n.getMessage('billingCycleYearly');
      default:
        return cycle;
    }
  }

  // Note: Alarm scheduling is now handled by the background service
  // This ensures no conflicts and proper service worker persistence

  async sendTestNotification(delayMinutes) {
    try {
      const testAlarmName = `test_${Date.now()}`;
      const when = delayMinutes === 0 ? Date.now() + 1000 : Date.now() + (delayMinutes * 60 * 1000);
      
      console.log(`Creating test alarm: ${testAlarmName}, when: ${when}, delay: ${delayMinutes} minutes`);
      await chrome.alarms.create(testAlarmName, { when });
      
      // Verify alarm was created
      const alarms = await chrome.alarms.getAll();
      console.log('All alarms after creation:', alarms);
      
      const message = delayMinutes === 0 
        ? chrome.i18n.getMessage('testNotificationScheduled') || 'Test notification scheduled!'
        : chrome.i18n.getMessage('testNotificationScheduledIn', [delayMinutes.toString()]) || `Test notification scheduled in ${delayMinutes} minute(s)!`;
      
      alert(message);
    } catch (error) {
      console.error('Failed to schedule test notification:', error);
      alert('Failed to schedule test notification');
    }
  }

  async testDailyBillingCheck() {
    try {
      // Send message to background script to trigger daily check
      await chrome.runtime.sendMessage({ action: 'testDailyCheck' });
      alert('Daily billing check triggered! Check console for details.');
    } catch (error) {
      console.error('Failed to trigger daily check:', error);
      alert('Failed to trigger daily check');
    }
  }

  async testAlarmScheduling() {
    try {
      // Send message to background script to trigger alarm scheduling test
      await chrome.runtime.sendMessage({ action: 'testAlarmScheduling' });
      alert('Alarm scheduling test triggered! Check console for details.');
    } catch (error) {
      console.error('Failed to trigger alarm scheduling test:', error);
      alert('Failed to trigger alarm scheduling test');
    }
  }

  async addToGoogleCalendar(subscription) {
    try {
      console.log('Starting Google Calendar integration...');
      
      // Get OAuth token with better error handling
      const token = await this.getGoogleCalendarToken();
      if (!token) {
        throw new Error('Failed to get authentication token');
      }
      
      console.log('Token obtained, creating calendar event...');
      
      // Create calendar event
      const event = {
        summary: chrome.i18n.getMessage('calendarEventTitle', [subscription.name]) || `${subscription.name} Billing`,
        description: chrome.i18n.getMessage('calendarEventDescription', [subscription.name, this.getLocalizedBillingCycle(subscription.billingCycle)]) || 
                    `Billing date for ${subscription.name} subscription (${this.getLocalizedBillingCycle(subscription.billingCycle)})`,
        start: {
          date: subscription.nextBillingDate.toISOString().split('T')[0]
        },
        end: {
          date: subscription.nextBillingDate.toISOString().split('T')[0]
        },
        reminders: {
          useDefault: false,
          overrides: subscription.reminderDays.map(days => ({
            method: 'popup',
            minutes: days * 24 * 60
          }))
        }
      };

      const response = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(event)
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error('Calendar API error:', response.status, errorText);
        throw new Error(`Calendar API error: ${response.status} - ${errorText}`);
      }

      const result = await response.json();
      console.log('Event created successfully:', result.htmlLink);
      
      // Store calendar event info with subscription
      subscription.calendarEventId = result.id;
      subscription.calendarEventLink = result.htmlLink;
      
      alert(chrome.i18n.getMessage('calendarAddSuccess') || 'Successfully added to Google Calendar!');
      
      return result;
    } catch (error) {
      console.error('Error adding to Google Calendar:', error);
      
      // More specific error messages
      if (error.message.includes('User did not approve')) {
        throw new Error('User did not approve calendar access');
      } else if (error.message.includes('403')) {
        throw new Error('Calendar access forbidden. Please check permissions.');
      } else if (error.message.includes('401')) {
        throw new Error('Authentication failed. Please try again.');
      }
      
      throw error;
    }
  }

  async getGoogleCalendarToken() {
    return new Promise((resolve, reject) => {
      console.log('Requesting Google Calendar token...');
      chrome.identity.getAuthToken({ interactive: true }, (token) => {
        if (chrome.runtime.lastError) {
          console.error('OAuth error:', chrome.runtime.lastError);
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          console.log('Token received:', token ? 'SUCCESS' : 'FAILED');
          resolve(token);
        }
      });
    });
  }
}

document.addEventListener('DOMContentLoaded', () => {
  new SubscriptionManager();
});