# 26 dB amplifier with the most bandwidth

An op-amp trades gain for bandwidth. With a gain-bandwidth product of $GBW$, a single non-inverting stage with closed-loop gain $G$ has a bandwidth of roughly

$$
f_{-3\,\text{dB}} \approx \frac{GBW}{G}
$$

so asking one 1 MHz op-amp for a gain of 20 (26 dB) leaves you about 50 kHz. Can a second op-amp buy back more than it costs?

## The task

Design a subcircuit `DUT` with ports `in`, `out`, `vcc`, `vee` and `gnd` that amplifies the signal on `in` by 26 dB.

The test bench powers it from ±15 V on `vcc` and `vee`, drives `in` from a 1 V AC source through 1 kΩ, and loads `out` with 2 kΩ to ground. Gain is measured from the source voltage, so an amplifier with a low input impedance loses gain in the 1 kΩ source resistance.

## The op-amp

`OPAMP_GENERIC` is a generic macromodel: 100 dB open-loop gain, a single pole at 10 Hz (so 1 MHz gain-bandwidth), 10 MΩ input resistance, 75 Ω output resistance, and an output that saturates about 1 V inside each rail. Its pins, in order: non-inverting input, inverting input, positive supply, negative supply, output.

## Rules

- Up to two `OPAMP_GENERIC` op-amps, E24 resistors from 100 Ω to 1 MΩ, and E12 capacitors from 1 pF to 1 µF.
- At most 12 parts in total.

## Pass conditions

1. Gain at 1 kHz between 25.5 dB and 26.5 dB.
2. At most 1 dB of peaking: the highest gain anywhere from 10 Hz to 100 MHz is no more than 1 dB above the 1 kHz gain.
3. Bandwidth of at least 40 kHz. Bandwidth here is the last frequency at which the gain falls through 23 dB (26 dB minus 3 dB).

## Scoring

Passing designs rank by bandwidth, highest first, then by fewest parts. The single-stage baseline reaches about 50 kHz.

## Why it matters

Gain staging is a daily decision in signal-chain design: one high-gain stage is simple, while two lower-gain stages are faster but cost parts, power and noise. Here the cost is only parts, so the question is how far the bandwidth can go.
