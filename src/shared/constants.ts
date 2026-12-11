// The constants a tool reads its letters as (π = 3.14159…). Each can be turned off in the tool's
// settings: the letter is then a name like any other, for the user to define (τ = 2).

export type ConstantId = 'pi' | 'e' | 'gamma' | 'tau';

export const BUILTIN_CONSTANTS: { id: ConstantId; symbol: string; value: string; name: string }[] = [
  { id: 'pi', symbol: 'π', value: '3.14159', name: 'pi' },
  { id: 'e', symbol: 'e', value: '2.71828', name: "Euler's number" },
  { id: 'gamma', symbol: 'γ', value: '0.57722', name: 'the Euler–Mascheroni constant' },
  { id: 'tau', symbol: 'τ', value: '6.28319', name: 'tau, 2π' },
];

export const constantSymbol = (id: ConstantId) => BUILTIN_CONSTANTS.find((c) => c.id === id)!.symbol;
