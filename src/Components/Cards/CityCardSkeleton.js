import React from 'react';
import styles from './Styles';
import {Shape as Skeleton, SkeletonGroup} from '../Common/Skeleton';
import {useTranslation} from 'react-i18next';

const CityCardSkeleton = ({type}) => {
  const {t} = useTranslation();

  return (
    <SkeletonGroup>
      <Skeleton
        style={
          type == t('HEADER.PLACE')
            ? styles.placeCardSkeleton
            : styles.cityCardSkeleton
        }
      />
    </SkeletonGroup>
  );
};

export default CityCardSkeleton;
