
/**
 * Formats a timestamp (number or Firebase Timestamp) into a localized date/time string.
 * Handles potential "Invalid Date" issues by checking for Firebase Timestamp objects.
 */
export const formatDateTime = (timestamp: any, options: Intl.DateTimeFormatOptions = { dateStyle: 'short', timeStyle: 'short' }) => {
  if (!timestamp) return 'N/A';
  
  let date: Date;
  
  if (typeof timestamp.toDate === 'function') {
    // Handle Firebase Timestamp
    date = timestamp.toDate();
  } else if (timestamp instanceof Date) {
    date = timestamp;
  } else {
    // Handle number or string
    date = new Date(timestamp);
  }

  if (isNaN(date.getTime())) {
    return 'Invalid Date';
  }

  return date.toLocaleString([], options);
};

/**
 * Formats a timestamp into a localized time string.
 */
export const formatTime = (timestamp: any) => {
  if (!timestamp) return 'N/A';
  
  let date: Date;
  
  if (typeof timestamp.toDate === 'function') {
    date = timestamp.toDate();
  } else if (timestamp instanceof Date) {
    date = timestamp;
  } else {
    date = new Date(timestamp);
  }

  if (isNaN(date.getTime())) {
    return 'Invalid Time';
  }

  return date.toLocaleTimeString();
};

/**
 * Formats a number as Philippine Peso currency.
 */
export const formatCurrency = (amount: number) => {
  return `₱${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

/**
 * Formats a number as Philippine Peso currency without decimals if possible.
 */
export const formatCurrencyCompact = (amount: number) => {
  return `₱${amount.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
};
