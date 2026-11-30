// Display formatting does not assert ownership or that the line is reachable.
export function formatPhone(value){const original=String(value||''),digits=original.replace(/\D/g,'');if(digits.length===11&&/^[78]/.test(digits))return '+7 '+digits.slice(1,4)+' '+digits.slice(4,7)+'-'+digits.slice(7,9)+'-'+digits.slice(9);return original}
export function canonicalPhone(value){const original=String(value||''),digits=original.replace(/\D/g,'');if(digits.length===11&&/^[78]/.test(digits))return '+7'+digits.slice(1);return original}
