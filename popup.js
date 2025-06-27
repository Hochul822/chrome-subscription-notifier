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

    // Validate that next billing date will be in the future
    const nextBillingDate = this.calculateNextBillingDate(subscriptionDateStr, billingCycle);
    const today = new Date();
    
    if (nextBillingDate <= today) {
      alert(chrome.i18n.getMessage('subscriptionDateTooOld'));
      return;
    }

    const subscriptionDate = new Date(subscriptionDateStr);
    const now = new Date();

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

    this.subscriptions.push(newSubscription);
    await this.saveSubscriptions();
    await this.scheduleNotifications(newSubscription);
    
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
    await this.clearNotifications(id);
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

  async scheduleNotifications(subscription) {
    try {
      for (const reminderDays of subscription.reminderDays) {
        const reminderDate = new Date(subscription.nextBillingDate);
        reminderDate.setDate(reminderDate.getDate() - reminderDays);
        
        if (reminderDate > new Date()) {
          const alarmName = `${subscription.id}_${reminderDays}`;
          await chrome.alarms.create(alarmName, {
            when: reminderDate.getTime()
          });
        }
      }
    } catch (error) {
      console.error('Failed to schedule notifications:', error);
    }
  }

  async clearNotifications(subscriptionId) {
    try {
      const alarms = await chrome.alarms.getAll();
      const subscriptionAlarms = alarms.filter(alarm => 
        alarm.name.startsWith(`${subscriptionId}_`)
      );
      
      for (const alarm of subscriptionAlarms) {
        await chrome.alarms.clear(alarm.name);
      }
    } catch (error) {
      console.error('Failed to clear notifications:', error);
    }
  }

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
}

document.addEventListener('DOMContentLoaded', () => {
  new SubscriptionManager();
});