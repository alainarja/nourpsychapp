// Same rule as the server: at least 8 characters, with letters and numbers.
export const passwordOk = (pw) => pw.length >= 8 && /[A-Za-z]/.test(pw) && /\d/.test(pw);
