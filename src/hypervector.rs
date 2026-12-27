use serde::{Deserialize, Serialize};

pub const DIMENSIONS: usize = 1024;
const WORDS: usize = DIMENSIONS / u64::BITS as usize;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Hypervector {
    pub bits: [u64; WORDS],
}

impl Hypervector {
    pub fn from_seed(mut seed: u64) -> Self {
        let mut bits = [0; WORDS];
        for word in &mut bits {
            seed ^= seed << 13;
            seed ^= seed >> 7;
            seed ^= seed << 17;
            *word = seed;
        }
        Self { bits }
    }

    pub fn from_text(text: &str) -> Self {
        let mut vector = Self::default();
        let mut hash = 0xcbf2_9ce4_8422_2325_u64;
        for byte in text.bytes() {
            hash ^= u64::from(byte);
            hash = hash.wrapping_mul(0x0000_0100_0000_01b3);
            let bit = (hash as usize) % DIMENSIONS;
            vector.bits[bit / 64] |= 1_u64 << (bit % 64);
        }
        for (index, word) in vector.bits.iter_mut().enumerate() {
            if *word == 0 {
                let mixed = hash.wrapping_add(index as u64 + 1);
                *word = 1_u64 << (mixed % 64);
            }
        }
        vector
    }

    pub fn random() -> Result<Self, getrandom::Error> {
        let mut seed = [0_u8; 8];
        getrandom::getrandom(&mut seed)?;
        Ok(Self::from_seed(u64::from_le_bytes(seed)))
    }

    #[inline]
    pub fn bind(&self, other: &Self) -> Self {
        let mut result = Self::default();
        for index in 0..WORDS {
            result.bits[index] = self.bits[index] ^ other.bits[index];
        }
        result
    }

    pub fn bundle(vectors: &[Self]) -> Self {
        if vectors.is_empty() {
            return Self::default();
        }
        if vectors.len() == 1 {
            return vectors[0];
        }
        let mut result = Self::default();
        if vectors.len() == 2 {
            for index in 0..WORDS {
                result.bits[index] = vectors[0].bits[index] & vectors[1].bits[index];
            }
            return result;
        }
        if vectors.len() == 3 {
            for index in 0..WORDS {
                let first = vectors[0].bits[index];
                let second = vectors[1].bits[index];
                let third = vectors[2].bits[index];
                result.bits[index] = (first & second) | (first & third) | (second & third);
            }
            return result;
        }
        let threshold = vectors.len() / 2;
        for word_index in 0..WORDS {
            let mut word = 0;
            for bit_index in 0..64 {
                let count = vectors
                    .iter()
                    .filter(|vector| vector.bits[word_index] & (1_u64 << bit_index) != 0)
                    .count();
                if count > threshold {
                    word |= 1_u64 << bit_index;
                }
            }
            result.bits[word_index] = word;
        }
        result
    }

    #[inline]
    pub fn hamming_distance(&self, other: &Self) -> u32 {
        self.bits
            .iter()
            .zip(other.bits.iter())
            .map(|(left, right)| (left ^ right).count_ones())
            .sum()
    }

    #[inline]
    pub fn similarity(&self, other: &Self) -> f32 {
        1.0 - self.hamming_distance(other) as f32 / DIMENSIONS as f32
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bind_is_xor_and_self_binding_is_zero() {
        let vector = Hypervector::from_seed(12);
        let other = Hypervector::from_seed(34);
        assert_eq!(vector.bind(&vector), Hypervector::default());
        assert_eq!(vector.bind(&other), other.bind(&vector));
    }

    #[test]
    fn bundle_uses_a_strict_majority() {
        let on = Hypervector {
            bits: [u64::MAX; WORDS],
        };
        let off = Hypervector::default();
        assert_eq!(Hypervector::bundle(&[on, on, off]), on);
        assert_eq!(Hypervector::bundle(&[on, off]), off);
    }

    #[test]
    fn similarity_is_normalized_hamming_similarity() {
        let zero = Hypervector::default();
        let mut one = zero;
        one.bits[0] = 1;
        assert_eq!(zero.similarity(&zero), 1.0);
        assert_eq!(zero.hamming_distance(&one), 1);
        assert_eq!(zero.similarity(&one), 1.0 - 1.0 / DIMENSIONS as f32);
    }
}
