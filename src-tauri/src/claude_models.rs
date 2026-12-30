use serde_json::Value;
use std::sync::Mutex;

// Only a successful live probe can seed the process-local model history.
static HISTORY: Mutex<Option<History>> = Mutex::new(None);

struct History {
    identity: String,
    observed: u64,
    meters: Vec<(Value, u64)>,
}

pub fn apply(quota: &mut Value) {
    let Some(meta) = quota.as_object_mut().and_then(|q| q.remove("_models")) else {
        return;
    };
    if let Ok(mut history) = HISTORY.lock() {
        merge(&mut history, quota, meta);
    }
}

fn merge(history: &mut Option<History>, quota: &mut Value, meta: Value) {
    let Some(identity) = meta["identity"].as_str() else {
        if quota["source"] == "live" {
            *history = None;
        }
        return;
    };
    let live = quota["source"] == "live";
    let Some(meters) = quota["meters"].as_array_mut() else {
        return;
    };
    let observed = meta["observed"].as_u64().unwrap_or_default();
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64;
    if history.as_ref().is_some_and(|h| h.identity != identity) {
        *history = None;
    }
    if meta["reported"] == true {
        let models = meters
            .iter()
            .skip(meta["start"].as_u64().unwrap_or_default() as usize);
        if live {
            if history.as_ref().is_some_and(|h| observed < h.observed) {
                return;
            }
            *history = Some(History {
                identity: identity.to_owned(),
                observed,
                meters: models
                    .enumerate()
                    .filter_map(|(i, m)| Some((m.clone(), meta["resets"][i].as_u64()?)))
                    .collect(),
            });
        } else if let Some(h) = history.as_mut().filter(|h| observed >= h.observed) {
            // A newer disk sample can withdraw models but cannot seed new ones.
            h.meters
                .retain(|(old, _)| models.clone().any(|m| m["label"] == old["label"]));
        }
    } else if let Some(h) = history {
        h.meters.retain(|(_, reset)| *reset > now);
        for (model, _) in &h.meters {
            if !meters.iter().any(|m| m["label"] == model["label"]) {
                meters.push(model.clone());
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn carry_only_verified_unexpired_live_models() {
        let mut history = None;
        let mut read = |id: &str, source: &str, reported: bool, observed: u64, rows: Value| {
            let mut q = json!({"source":source,"meters":rows});
            merge(
                &mut history,
                &mut q,
                json!({"identity":id,"observed":observed,"reported":reported,"start":0,"resets":[4102444800000_u64,1]}),
            );
            q["meters"].take()
        };
        let models = json!([{"label":"A"},{"label":"B"}]);
        read("a", "live", true, 10, models.clone());
        read("a", "local", true, 9, json!([]));
        assert_eq!(
            read("a", "local", false, 11, json!([])),
            json!([{"label":"A"}])
        );
        read("a", "local", true, 12, json!([]));
        assert_eq!(read("a", "live", false, 13, json!([])), json!([]));
        read("a", "live", true, 14, models.clone());
        assert_eq!(read("b", "live", false, 15, json!([])), json!([]));
        assert_eq!(read("a", "live", false, 16, json!([])), json!([]));
        read("a", "live", true, 17, models);
        read("a", "live", true, 18, json!([]));
        assert_eq!(read("a", "live", false, 19, json!([])), json!([]));
    }
}
