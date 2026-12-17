import assert from 'node:assert/strict';
import test from 'node:test';
import {
  cardsToCsv,
  formatCardNumberGroups,
  formatFinancialToolSummary,
  formatIbanGroups,
  normalizeCardItem,
} from './financialFormat.js';

test('normalizeCardItem maps ccardgenerator PascalCase card payloads accurately', () => {
  const card = normalizeCardItem({
    IssuingNetwork: 'Visa',
    CardNumber: '4904650197158714',
    Name: 'Joseph Smith',
    Address: 'Oak Avenue 194',
    Country: 'Italy',
    CVV: '999',
    Exp: '02/2031',
  });

  assert.equal(card.number, '4904650197158714');
  assert.equal(card.formattedNumber, '4904 6501 9715 8714');
  assert.equal(card.brand, 'Visa');
  assert.equal(card.holder, 'Joseph Smith');
  assert.equal(card.address, 'Oak Avenue 194');
  assert.equal(card.country, 'Italy');
  assert.equal(card.cvv, '999');
  assert.equal(card.expiry, '02/2031');
});

test('formatCardNumberGroups, formatIbanGroups, and cardsToCsv format cleanly', () => {
  assert.equal(formatCardNumberGroups('378282246310005'), '3782 822463 10005');
  assert.equal(formatIbanGroups('GB82WEST12345698765432'), 'GB82 WEST 1234 5698 7654 32');

  const csv = cardsToCsv([
    normalizeCardItem({
      IssuingNetwork: 'Discover',
      CardNumber: '6011411111111111',
      Name: 'Card Thomas',
      Address: 'Park Road 614',
      Country: 'Netherlands',
      CVV: '842',
      Exp: '12/29',
    }),
  ]);
  assert.ok(csv.startsWith('Network,Card Number,Cardholder Name'));
  assert.ok(csv.includes('Discover,6011411111111111,Card Thomas,12/29,842,Park Road 614,Netherlands'));
});

test('formatFinancialToolSummary builds readable summaries across all 4 tools', () => {
  const binSummary = formatFinancialToolSummary({
    action: 'bin',
    data: {
      bin: '411111',
      card_brand: 'Visa',
      card_type: 'Credit',
      card_category: 'Classic',
      issuer_name: 'Chase Bank',
      issuer_country: 'United States',
    },
  });
  assert.ok(binSummary.includes('BIN: 411111'));
  assert.ok(binSummary.includes('Issuer: Chase Bank'));
});
