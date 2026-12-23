//! Demo Counter — a small Soroban contract for the Stellar Wallet Dashboard.
//!
//! This contract is for **demonstration purposes only**.  It is not audited
//! and is not required by the dashboard; the dashboard is read-only and never
//! interacts with any deployed contract.
//!
//! # Storage layout
//! | Key                | Storage type | Description                         |
//! |--------------------|--------------|-------------------------------------|
//! | `DataKey::Admin`   | Instance     | Address authorised to call `reset`. |
//! | `DataKey::Counter` | Persistent   | Current counter value (`u64`).      |
//!
//! # Events
//! | Static topic  | Data field | Emitted by  |
//! |---------------|------------|-------------|
//! | `"increment"` | new value  | `increment` |
//! | `"reset"`     | new value  | `reset`     |
//!
//! # TTLs
//! Every write extends both the instance TTL and the persistent counter entry.
//! Values are sized against the mainnet network settings published at
//! <https://developers.stellar.org/docs/networks/resource-limits-fees>
//! (read 2026-12-03 at ledger 65,799,107, Protocol 30):
//!
//!   - `min_persistent_ttl` = 2,073,600 ledgers (~120 days at 5 s/ledger)
//!   - `max_entry_ttl`      = 3,110,400 ledgers (~180 days at 5 s/ledger)
//!
//! `TTL_THRESHOLD` is set to half the minimum persistent TTL (~60 days).
//! An extension only fires when the remaining TTL falls at or below that
//! threshold, so a freshly created or recently extended entry (~120–180 days
//! remaining) is left untouched.  When an extension does fire the TTL is
//! pushed to `TTL_EXTEND_TO` = 3,110,400 ledgers (~180 days, the network
//! maximum).

#![no_std]

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, Address, Env,
};

// ── Constants ─────────────────────────────────────────────────────────────────

/// TTL threshold (~60 days).  The extension fires only when remaining TTL ≤
/// this value — half of mainnet `min_persistent_ttl` (2,073,600 ledgers).
const TTL_THRESHOLD: u32 = 1_036_800;

/// Extend-to value (~180 days, mainnet `max_entry_ttl`).
const TTL_EXTEND_TO: u32 = 3_110_400;

/// Maximum value the counter may reach.
const MAX_VALUE: u64 = 1_000_000;

// ── Storage keys ──────────────────────────────────────────────────────────────

#[contracttype]
pub enum DataKey {
    Admin,
    Counter,
}

// ── Errors ────────────────────────────────────────────────────────────────────

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    /// Counter would exceed `MAX_VALUE`.
    Overflow = 1,
}

// ── Events ────────────────────────────────────────────────────────────────────

/// Emitted by `increment`.  Static topic derived from struct name: `"increment"`.
/// Data is the new counter value as a single `u64`.
#[contractevent(data_format = "single-value")]
pub struct Increment {
    pub value: u64,
}

/// Emitted by `reset`.  Static topic: `"reset"`.
/// Data is the new counter value as a single `u64`.
#[contractevent(data_format = "single-value")]
pub struct Reset {
    pub value: u64,
}

// ── Contract ──────────────────────────────────────────────────────────────────

#[contract]
pub struct DemoCounter;

#[contractimpl]
impl DemoCounter {
    // ── constructor ───────────────────────────────────────────────────────────

    /// Called once at deploy time by the host.  Sets `admin` and the starting
    /// `value`.  `admin` must authorise the deploy transaction.
    ///
    /// `__constructor` is invoked by the host during deployment and cannot be
    /// called again after the contract is deployed.
    pub fn __constructor(env: Env, admin: Address, value: u64) -> Result<(), Error> {
        admin.require_auth();

        if value > MAX_VALUE {
            return Err(Error::Overflow);
        }

        env.storage().instance().set(&DataKey::Admin, &admin);
        env.storage().persistent().set(&DataKey::Counter, &value);
        Self::bump_ttls(&env);
        Ok(())
    }

    // ── increment ─────────────────────────────────────────────────────────────

    /// Increment the counter by `by`.  The caller must authorise this call.
    ///
    /// Returns the new value, or `Error::Overflow` if the new value would
    /// exceed `MAX_VALUE`.
    ///
    /// `require_auth` enforces authorisation at the host level; there is no
    /// separate `Unauthorized` error returned by this function.
    pub fn increment(env: Env, caller: Address, by: u64) -> Result<u64, Error> {
        caller.require_auth();

        let current: u64 = env
            .storage()
            .persistent()
            .get(&DataKey::Counter)
            .unwrap_or(0);

        let next = current
            .checked_add(by)
            .filter(|&v| v <= MAX_VALUE)
            .ok_or(Error::Overflow)?;

        env.storage().persistent().set(&DataKey::Counter, &next);
        Self::bump_ttls(&env);

        Increment { value: next }.publish(&env);

        Ok(next)
    }

    // ── reset ─────────────────────────────────────────────────────────────────

    /// Reset the counter to `value`.  Only the admin may call this.
    ///
    /// `require_auth` on the stored admin address enforces authorisation at
    /// the host level.  A non-admin signer is rejected by the host before any
    /// Rust code runs; there is no `Unauthorized` error returned by this
    /// function.
    ///
    /// Returns the new value, or `Error::Overflow` if `value` exceeds
    /// `MAX_VALUE`.
    pub fn reset(env: Env, value: u64) -> Result<u64, Error> {
        let admin: Address = env.storage().instance().get(&DataKey::Admin).unwrap(); // always set by __constructor

        admin.require_auth();

        if value > MAX_VALUE {
            return Err(Error::Overflow);
        }

        env.storage().persistent().set(&DataKey::Counter, &value);
        Self::bump_ttls(&env);

        Reset { value }.publish(&env);

        Ok(value)
    }

    // ── read-only ─────────────────────────────────────────────────────────────

    /// Return the current counter value.
    pub fn value(env: Env) -> u64 {
        env.storage()
            .persistent()
            .get(&DataKey::Counter)
            .unwrap_or(0)
    }

    /// Return the admin address.
    pub fn admin(env: Env) -> Address {
        env.storage().instance().get(&DataKey::Admin).unwrap() // always set by __constructor
    }

    // ── internal ──────────────────────────────────────────────────────────────

    fn bump_ttls(env: &Env) {
        env.storage()
            .instance()
            .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
        env.storage()
            .persistent()
            .extend_ttl(&DataKey::Counter, TTL_THRESHOLD, TTL_EXTEND_TO);
    }
}

// ── Tests ─────────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;
    use soroban_sdk::{
        testutils::{
            Address as _, AuthorizedFunction, AuthorizedInvocation, Events, MockAuth,
            MockAuthInvoke,
        },
        vec, Address, Env, IntoVal, Symbol,
    };

    // ── Helpers ───────────────────────────────────────────────────────────────

    /// Register the contract with constructor args (admin, value=0).
    /// All auth is mocked.  Returns (env, client, admin).
    fn setup() -> (Env, DemoCounterClient<'static>, Address) {
        let env = Env::default();
        env.mock_all_auths();
        let admin = Address::generate(&env);
        let contract_id = env.register(DemoCounter, (&admin, 0_u64));
        let client = DemoCounterClient::new(&env, &contract_id);
        (env, client, admin)
    }

    // ── constructor ───────────────────────────────────────────────────────────

    #[test]
    fn test_constructor_sets_value_and_admin() {
        let (env, client, admin) = setup();

        // Check auth immediately after construction, before any other call,
        // because env.auths() returns the record of the last invocation only.
        assert_eq!(
            env.auths(),
            [(
                admin.clone(),
                AuthorizedInvocation {
                    function: AuthorizedFunction::Contract((
                        client.address.clone(),
                        Symbol::new(&env, "__constructor"),
                        (admin.clone(), 0_u64).into_val(&env),
                    )),
                    sub_invocations: [].into(),
                }
            )]
        );

        assert_eq!(client.value(), 0);
        assert_eq!(client.admin(), admin);
    }

    #[test]
    fn test_constructor_with_nonzero_value() {
        let env = Env::default();
        env.mock_all_auths();
        let admin = Address::generate(&env);
        let contract_id = env.register(DemoCounter, (&admin, 42_u64));
        let client = DemoCounterClient::new(&env, &contract_id);
        assert_eq!(client.value(), 42);
    }

    /// A starting value above MAX_VALUE panics at registration.
    #[test]
    #[should_panic]
    fn test_constructor_overflow_panics() {
        let env = Env::default();
        env.mock_all_auths();
        let admin = Address::generate(&env);
        env.register(DemoCounter, (&admin, MAX_VALUE + 1));
    }

    // ── increment ─────────────────────────────────────────────────────────────

    #[test]
    fn test_increment_basic() {
        let (_, client, _) = setup();
        let caller = Address::generate(&client.env);
        let next = client.increment(&caller, &5);
        assert_eq!(next, 5);
        assert_eq!(client.value(), 5);
    }

    #[test]
    fn test_increment_requires_auth() {
        let (env, client, _) = setup();
        let caller = Address::generate(&env);
        client.increment(&caller, &1);

        let auths = env.auths();
        let last = auths.last().unwrap();
        assert_eq!(last.0, caller);
    }

    #[test]
    fn test_increment_overflow() {
        let (_, client, _) = setup();
        client.reset(&MAX_VALUE);
        let caller = Address::generate(&client.env);
        let err = client.try_increment(&caller, &1).unwrap_err().unwrap();
        assert_eq!(err, Error::Overflow);
    }

    #[test]
    fn test_increment_overflow_checked_add() {
        let (_, client, _) = setup();
        client.reset(&MAX_VALUE);
        let caller = Address::generate(&client.env);
        let err = client
            .try_increment(&caller, &u64::MAX)
            .unwrap_err()
            .unwrap();
        assert_eq!(err, Error::Overflow);
    }

    #[test]
    fn test_increment_emits_event() {
        let (env, client, _) = setup();
        let caller = Address::generate(&env);
        client.increment(&caller, &7);

        assert_eq!(
            env.events().all(),
            vec![
                &env,
                (
                    client.address.clone(),
                    (Symbol::new(&env, "increment"),).into_val(&env),
                    7_u64.into_val(&env),
                )
            ]
        );
    }

    #[test]
    fn test_increment_multiple_times_accumulates() {
        let (_, client, _) = setup();
        let caller = Address::generate(&client.env);
        client.increment(&caller, &3);
        client.increment(&caller, &3);
        client.increment(&caller, &3);
        assert_eq!(client.value(), 9);
    }

    // ── reset ─────────────────────────────────────────────────────────────────

    #[test]
    fn test_reset_by_admin() {
        let (_, client, _) = setup();
        let caller = Address::generate(&client.env);
        client.increment(&caller, &50);
        let val = client.reset(&0);
        assert_eq!(val, 0);
        assert_eq!(client.value(), 0);
    }

    #[test]
    fn test_reset_requires_admin_auth() {
        let (env, client, admin) = setup();
        client.reset(&0);
        let auths = env.auths();
        let last = auths.last().unwrap();
        assert_eq!(last.0, admin);
    }

    /// A non-admin address authorising reset is rejected by the host.
    /// `require_auth` on the stored admin address rejects any other signer
    /// before Rust code runs; `try_reset` returns a host-level `Err`.
    #[test]
    fn test_reset_non_admin_rejected() {
        let env = Env::default();
        env.mock_all_auths();
        let admin = Address::generate(&env);
        let non_admin = Address::generate(&env);
        let contract_id = env.register(DemoCounter, (&admin, 0_u64));
        let client = DemoCounterClient::new(&env, &contract_id);

        // Replace mock_all_auths with a targeted mock that only approves
        // non_admin for the reset call — the contract requires admin, so the
        // host must reject it.
        env.mock_auths(&[MockAuth {
            address: &non_admin,
            invoke: &MockAuthInvoke {
                contract: &contract_id,
                fn_name: "reset",
                args: (0_u64,).into_val(&env),
                sub_invokes: &[],
            },
        }]);
        let result = client.try_reset(&0);
        assert!(
            result.is_err(),
            "reset authorised by a non-admin must be rejected"
        );
    }

    #[test]
    fn test_reset_overflow() {
        let (_, client, _) = setup();
        let err = client.try_reset(&(MAX_VALUE + 1)).unwrap_err().unwrap();
        assert_eq!(err, Error::Overflow);
    }

    #[test]
    fn test_reset_emits_event() {
        let (env, client, _) = setup();
        client.reset(&5);

        assert_eq!(
            env.events().all(),
            vec![
                &env,
                (
                    client.address.clone(),
                    (Symbol::new(&env, "reset"),).into_val(&env),
                    5_u64.into_val(&env),
                )
            ]
        );
    }

    // ── value / admin (read-only) ─────────────────────────────────────────────

    #[test]
    fn test_value_starts_at_zero() {
        let (_, client, _) = setup();
        assert_eq!(client.value(), 0);
    }

    #[test]
    fn test_admin_returns_constructor_admin() {
        let (_, client, admin) = setup();
        assert_eq!(client.admin(), admin);
    }

    // ── unauthorized calls ────────────────────────────────────────────────────

    /// Without any mock covering the caller, increment's require_auth aborts
    /// the host before Rust code runs.  try_increment returns a host-level Err.
    #[test]
    fn test_increment_unauthorized_aborts() {
        let env = Env::default();
        env.mock_all_auths();
        let admin = Address::generate(&env);
        let contract_id = env.register(DemoCounter, (&admin, 0_u64));
        let client = DemoCounterClient::new(&env, &contract_id);

        let caller = Address::generate(&env);
        let non_caller = Address::generate(&env);

        // Supply a mock for a *different* address — caller's auth is unsatisfied.
        env.mock_auths(&[MockAuth {
            address: &non_caller,
            invoke: &MockAuthInvoke {
                contract: &contract_id,
                fn_name: "increment",
                args: (&caller, 1_u64).into_val(&env),
                sub_invokes: &[],
            },
        }]);
        let result = client.try_increment(&caller, &1);
        assert!(result.is_err(), "increment without valid auth must fail");
    }
}
