# 1 kHz RC low-pass from standard values

A resistor and a capacitor make the simplest filter there is, and its corner frequency is

$$
f_c = \frac{1}{2\pi R C}
$$

The catch is that you can't buy any value you like. Resistors and capacitors come in preferred-number series, so a design that needs $R = 1591.5\ \Omega$ has to settle for the nearest standard part, or combine parts to get closer. This challenge is about that trade-off.

## The task

Design a subcircuit `DUT` with ports `in`, `out` and `gnd` that low-pass filters the signal on `in`.

The test bench drives `in` from a 1 V AC source with 50 Ω of output resistance, and loads `out` with 100 kΩ in parallel with 10 pF, roughly what a scope probe looks like. Both of those shift the corner, so a textbook $R$ and $C$ won't land exactly where the formula says.

## Rules

- Resistors must be E24 values between 10 Ω and 1 MΩ. Capacitors must be E12 values between 1 pF and 100 µF.
- At most 8 parts in total.
- The −3 dB frequency is where the gain from the 1 V source reaches −3 dB (absolute, not relative to the passband).

## Pass conditions

1. The −3 dB point is between 950 Hz and 1050 Hz.
2. The gain at 10 Hz is no lower than −0.5 dB, so the series resistance can't be too large against the 100 kΩ load.
3. The gain at 10 kHz is −19 dB or lower.

## Scoring

Passing designs rank by fewest parts first, then by how close the −3 dB point is to 1 kHz. Two parts is the minimum, so the real contest is how close a single standard pair can get once the source and load are taken into account.

## Why it matters

Every analog front end, sensor input and ADC driver starts with a filter like this, and every real one is built from standard values with tolerance stack-up. Getting comfortable with E-series arithmetic is the first step toward the tolerance challenges.
