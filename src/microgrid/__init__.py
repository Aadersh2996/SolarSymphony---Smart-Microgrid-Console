"""SolarSymphony core microgrid package.

Binding sign convention (Handbook Ch. 6/17/21):
    N_t = load_w_t - pv_w_t
    B_t > 0  => battery discharging into the system
    B_t < 0  => battery charging from the system
    G_t = N_t - B_t  (> 0 grid import, < 0 grid export)
    E_{t+1} = E_t - max(B_t, 0)*dt_h/eta_discharge + max(-B_t, 0)*dt_h*eta_charge
"""

__version__ = "0.1.0"
__schema_version__ = 1
