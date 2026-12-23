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
//! Every write extends both the instance TTL and the persistent counter entry
//! to `MIN_TTL_LEDGERS` (17 280 ledgers ≈ 24 h at ~5 s/ledger).

#![no_std]

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, Address, Env,
};

// ── Constants ─────────────────────────────────────────────────────────────────

/// Minimum TTL extension applied to both storage kinds on every write.
/// 17 280 ledgers ≈ 24 hours at ~5 s/ledger.
const MIN_TTL_LEDGERS: u32 = 17_280;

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
    /// Counter has not been initialised yet.
    NotInitialized = 1,
    /// Counter would exceed `MAX_VALUE`.
    Overflow = 2,
    /// Caller is not the admin.
    Unauthorized = 3,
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
    // ── init ──────────────────────────────────────────────────────────────────

    /// Initialise the contract.  Sets `admin` and the starting `value`.
    /// May only be called once; a second call returns `Error::Unauthorized`.
    /// `admin` must authorise this call.
    pub fn init(env: Env, admin: Address, value: u64) -> Result<(), Error> {
        admin.require_auth();

        if env.storage().instance().has(&DataKey::Admin) {
            return Err(Error::Unauthorized);
        }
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
    /// Returns the new value, or:
    /// - `Error::NotInitialized` — `init` has not been called.
    /// - `Error::Overflow` — new value would exceed `MAX_VALUE`.
    pub fn increment(env: Env, caller: Address, by: u64) -> Result<u64, Error> {
        caller.require_auth();

        if !env.storage().instance().has(&DataKey::Admin) {
            return Err(Error::NotInitialized);
        }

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
    /// Returns the new value, or:
    /// - `Error::NotInitialized` — `init` has not been called.
    /// - `Error::Unauthorized` — caller is not the admin.
    /// - `Error::Overflow` — `value` exceeds `MAX_VALUE`.
    pub fn reset(env: Env, value: u64) -> Result<u64, Error> {
        let admin: Address = env
            .storage()
            .instance()
            .get(&DataKey::Admin)
            .ok_or(Error::NotInitialized)?;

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

    /// Return the current counter value, or `Error::NotInitialized`.
    pub fn value(env: Env) -> Result<u64, Error> {
        env.storage()
            .persistent()
            .get(&DataKey::Counter)
            .ok_or(Error::NotInitialized)
    }

    /// Return the admin address, or `Error::NotInitialized`.
    pub fn admin(env: Env) -> Result<Address, Error> {
        env.storage()
            .instance()
            .get(&DataKey::Admin)
            .ok_or(Error::NotInitialized)
    }

    // ── internal ──────────────────────────────────────────────────────────────

    fn bump_ttls(env: &Env) {
        env.storage()
            .instance()
            .extend_ttl(MIN_TTL_LEDGERS, MIN_TTL_LEDGERS);
        env.storage()
            .persistent()
            .extend_ttl(&DataKey::Counter, MIN_TTL_LEDGERS, MIN_TTL_LEDGERS);
    }
}

// ── Tests ─────────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;
    use soroban_sdk::{
        testutils::{Address as _, AuthorizedFunction, AuthorizedInvocation, Events},
        vec, Address, Env, IntoVal, Symbol,
    };

    // ── Helpers ───────────────────────────────────────────────────────────────

    /// Create a fresh environment with all auth mocked, register the contract,
    /// and return the env, a client, and a generated admin address.
    fn setup() -> (Env, DemoCounterClient<'static>, Address) {
        let env = Env::default();
        env.mock_all_auths();
        let contract_id = env.register(DemoCounter, ());
        let client = DemoCounterClient::new(&env, &contract_id);
        let admin = Address::generate(&env);
        (env, client, admin)
    }

    // ── init ──────────────────────────────────────────────────────────────────

    #[test]
    fn test_init_sets_value_and_admin() {
        let (env, client, admin) = setup();
        client.init(&admin, &0);

        // Check auth immediately after init — before any other client calls,
        // because env.auths() returns the auth record of the *last* invocation.
        assert_eq!(
            env.auths(),
            [(
                admin.clone(),
                AuthorizedInvocation {
                    function: AuthorizedFunction::Contract((
                        client.address.clone(),
                        Symbol::new(&env, "init"),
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
    fn test_init_with_nonzero_value() {
        let (_, client, admin) = setup();
        client.init(&admin, &42);
        assert_eq!(client.value(), 42);
    }

    #[test]
    fn test_init_twice_returns_unauthorized() {
        let (_, client, admin) = setup();
        client.init(&admin, &0);
        let err = client.try_init(&admin, &0).unwrap_err().unwrap();
        assert_eq!(err, Error::Unauthorized);
    }

    #[test]
    fn test_init_overflow_rejected() {
        let (_, client, admin) = setup();
        let err = client
            .try_init(&admin, &(MAX_VALUE + 1))
            .unwrap_err()
            .unwrap();
        assert_eq!(err, Error::Overflow);
    }

    // ── increment ─────────────────────────────────────────────────────────────

    #[test]
    fn test_increment_basic() {
        let (_, client, admin) = setup();
        client.init(&admin, &10);
        let caller = Address::generate(&client.env);

        let next = client.increment(&caller, &5);
        assert_eq!(next, 15);
        assert_eq!(client.value(), 15);
    }

    #[test]
    fn test_increment_requires_auth() {
        let (env, client, admin) = setup();
        client.init(&admin, &0);
        let caller = Address::generate(&env);
        client.increment(&caller, &1);

        // The last auth entry must be for the caller, not the admin.
        let auths = env.auths();
        let last = auths.last().unwrap();
        assert_eq!(last.0, caller);
    }

    #[test]
    fn test_increment_not_initialized() {
        let (_, client, _) = setup();
        let caller = Address::generate(&client.env);
        let err = client.try_increment(&caller, &1).unwrap_err().unwrap();
        assert_eq!(err, Error::NotInitialized);
    }

    #[test]
    fn test_increment_overflow() {
        let (_, client, admin) = setup();
        client.init(&admin, &MAX_VALUE);
        let caller = Address::generate(&client.env);
        let err = client.try_increment(&caller, &1).unwrap_err().unwrap();
        assert_eq!(err, Error::Overflow);
    }

    #[test]
    fn test_increment_overflow_checked_add() {
        // u64::MAX would overflow checked_add; both paths must fail with Overflow.
        let (_, client, admin) = setup();
        client.init(&admin, &MAX_VALUE);
        let caller = Address::generate(&client.env);
        let err = client
            .try_increment(&caller, &u64::MAX)
            .unwrap_err()
            .unwrap();
        assert_eq!(err, Error::Overflow);
    }

    #[test]
    fn test_increment_emits_event() {
        let (env, client, admin) = setup();
        client.init(&admin, &0);
        let caller = Address::generate(&env);
        client.increment(&caller, &7);

        // The emitted event: topic="increment", data=7u64.
        // env.events().all() returns soroban_sdk::Vec<(Address, Vec<Val>, Val)>.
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
        let (_, client, admin) = setup();
        client.init(&admin, &0);
        let caller = Address::generate(&client.env);
        client.increment(&caller, &3);
        client.increment(&caller, &3);
        client.increment(&caller, &3);
        assert_eq!(client.value(), 9);
    }

    // ── reset ─────────────────────────────────────────────────────────────────

    #[test]
    fn test_reset_by_admin() {
        let (_, client, admin) = setup();
        client.init(&admin, &100);
        let caller = Address::generate(&client.env);
        client.increment(&caller, &50);

        let val = client.reset(&0);
        assert_eq!(val, 0);
        assert_eq!(client.value(), 0);
    }

    #[test]
    fn test_reset_requires_admin_auth() {
        let (env, client, admin) = setup();
        client.init(&admin, &5);
        client.reset(&0);

        // The last auth entry must be for the admin.
        let auths = env.auths();
        let last = auths.last().unwrap();
        assert_eq!(last.0, admin);
    }

    #[test]
    fn test_reset_not_initialized() {
        let (_, client, _) = setup();
        let err = client.try_reset(&0).unwrap_err().unwrap();
        assert_eq!(err, Error::NotInitialized);
    }

    #[test]
    fn test_reset_overflow() {
        let (_, client, admin) = setup();
        client.init(&admin, &0);
        let err = client.try_reset(&(MAX_VALUE + 1)).unwrap_err().unwrap();
        assert_eq!(err, Error::Overflow);
    }

    #[test]
    fn test_reset_emits_event() {
        let (env, client, admin) = setup();
        client.init(&admin, &99);
        client.reset(&5);

        // The emitted event: topic="reset", data=5u64.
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
    fn test_value_not_initialized() {
        let (_, client, _) = setup();
        let err = client.try_value().unwrap_err().unwrap();
        assert_eq!(err, Error::NotInitialized);
    }

    #[test]
    fn test_admin_not_initialized() {
        let (_, client, _) = setup();
        let err = client.try_admin().unwrap_err().unwrap();
        assert_eq!(err, Error::NotInitialized);
    }

    // ── unauthorized calls ────────────────────────────────────────────────────

    #[test]
    fn test_increment_unauthorized_panics() {
        // Without mock_all_auths, require_auth aborts the host before the
        // Rust error path runs — try_increment returns a host-level Err.
        let env = Env::default();
        // No mock_all_auths.
        let contract_id = env.register(DemoCounter, ());
        let client = DemoCounterClient::new(&env, &contract_id);
        let result = client.try_increment(&Address::generate(&env), &1);
        assert!(result.is_err(), "increment without auth must fail");
    }

    #[test]
    fn test_reset_auth_is_always_admin() {
        // Even with mock_all_auths (which approves everything), verify that the
        // auth record shows admin as the authorising party for reset.
        let (env, client, admin) = setup();
        client.init(&admin, &10);
        client.reset(&0);
        let auths = env.auths();
        let last = auths.last().unwrap();
        assert_eq!(last.0, admin, "reset must require admin auth");
    }
}
