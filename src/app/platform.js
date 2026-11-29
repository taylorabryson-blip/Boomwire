// Runs before CSS paints so Android gets its own look.
document.documentElement.dataset.platform = /Android/i.test(navigator.userAgent) ? 'android' : 'ios';
