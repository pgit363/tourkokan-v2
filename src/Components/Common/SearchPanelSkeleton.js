import React from 'react';
import {View} from 'react-native';
import styles from './Styles';
import {Shape as Skeleton, SkeletonGroup} from './Skeleton';

const SearchPanelSkeleton = () => {
  return (
    <SkeletonGroup>
      <View>
        <Skeleton
          style={styles.fieldsViewSkeleton}
        />
        <Skeleton
          style={styles.fieldsViewSkeleton}
        />
        <Skeleton
          style={styles.searchButtonSkeleton}
        />
      </View>
    </SkeletonGroup>
  );
};

export default SearchPanelSkeleton;
