# kanga_auto_simulation

Provide repeatable simulation scenarios for autonomy trials.

## Owns

- Simulated camera inputs matching the physical camera topic contracts
- Routes for measuring drift, tracking loss and loop closure
- Scenarios for cube localisation, obstacle clearing and excavation trials

## Boundary

`kanga_sim` composes the simulated rover. Keep simulation ground truth
separate from estimator inputs and use it to evaluate results.
