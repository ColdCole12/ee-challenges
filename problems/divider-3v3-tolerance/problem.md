# 3.3 V divider that survives 5% resistors

A two-resistor divider is the first circuit most people learn:

$$
V_{out} = V_{in}\,\frac{R_2}{R_1 + R_2}
$$

On paper it's exact. On a production line every resistor is off by some random amount, and the errors in the two arms don't cancel. This challenge grades the design the way a factory would: build it 1000 times with random ±5% parts and count how many units come out in spec.

## The task

Design a subcircuit `DUT` with ports `in`, `out` and `gnd` that divides the 5 V on `in` down to 3.3 V on `out`.

The test bench drives `in` from an ideal 5 V source. `out` feeds an ADC input, modeled as 10 MΩ to ground.

## Rules

- E24 resistors from 100 Ω to 100 kΩ only, at most 10 of them.
- In each of 1000 Monte Carlo builds, every resistor gets an independent random error. Errors are normally distributed with σ = 5/3 %, so ±5% is the 3σ limit, and anything beyond ±5% is clipped to it.
- The random sequence is fixed (seed 20261202), so the same netlist always gets the same yield. Draws are made resistor by resistor in netlist order.

## Pass conditions

1. The nominal design (every resistor at its marked value) gives 3.2505 V to 3.3495 V (3.3 V ±1.5%).
2. At least 99% of the 1000 Monte Carlo builds also land in that window.

## Scoring

Passing designs rank first by fewest resistors, then by lowest current drawn from the 5 V supply. Ties go to the earlier submission.

## What we know

- Two resistors aren't enough. The best two-resistor design reaches 94.5% (945 of 1000 builds).
- Three aren't either. We searched every three-resistor arrangement of allowed values: two in series or in parallel in either arm, and a resistor in series with the output. We also tried every line order. The best reaches 98.0%.
- Four can pass. The baseline puts two resistors in series in each arm (4.7 kΩ + 5.1 kΩ over 9.1 kΩ + 10 kΩ). It reaches 99.5% and draws about 173 µA.

So the race is on the second key. How little current can a four-resistor design draw and still pass?

## Why it matters

Reference dividers, ADC scaling networks and feedback dividers for regulators all live with resistor tolerance. Putting parts in series or parallel averages out their independent errors. That's often cheaper than buying 1% parts, as long as you know how many you need.
