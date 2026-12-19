import React, {useEffect, useState} from 'react';
import {View, ImageBackground, TouchableOpacity, Share} from 'react-native';
import styles from './Styles';
import Path from '../../Services/Api/BaseUrl';
import GlobalText from '../Customs/Text';
import ComingSoon from '../Common/ComingSoon';
import CategoryArt from '../Common/CategoryArt';
import Octicons from 'react-native-vector-icons/Octicons';
import COLOR from '../../Services/Constants/COLORS';
import {useFavourite, FAV} from '../../Services/favourites';
import DIMENSIONS from '../../Services/Constants/DIMENSIONS';
import StarRating from 'react-native-star-rating-widget'; // Updated import
import AsyncStorage from '@react-native-async-storage/async-storage';
import {comnPost} from '../../Services/Api/CommonServices';
import {useTranslation} from 'react-i18next';
import {placeLink} from '../../Services/deepLinks';
import {AWS_URL} from '@env';
import {createLogger} from '../../Services/Logger';

const log = createLogger('CityCardSmall');

const CityCardSmall = ({data, reload, navigation, addComment, onClick}) => {
  const {t} = useTranslation();

  const [isVisible, setIsVisible] = useState(false);
  // Favourite state is central now — see src/Services/favourites.js. Every
  // other screen showing this item updates with it, and nothing re-fetches.
  const {isFav, pending: favPending, toggle: toggleFav} = useFavourite(
    FAV.SITE,
    data?.id,
    data,
  );
  const [rating, setRating] = useState(data?.rating_avg_rate || 0);
  const [commentCount, setCommentCount] = useState(data?.comment_count || 0);
  const [rate, setRate] = useState(data?.rate?.rating_avg_rate || 0);
  const [cardType, setCardType] = useState('city');

  useEffect(() => {
    setRating(data?.rating_avg_rate || 0);
  }, [rate]);

  const onHeartClick = () => {
    // The store handles the optimistic flip, the API call and the rollback.
    toggleFav();
  };

  const onShareClick = async () => {
    try {
      // The town's own page: opens in the app when it is installed, on the
      // website when it is not (a town is a place, see placeLinks.js).
      const link = placeLink(data.id);
      const result = await Share.share({
        message: [
          [data.name, data.tag_line].filter(Boolean).join(' — '),
          t('SITE_DETAIL.SHARE_TEXT'),
          link,
        ].filter(Boolean).join('\n'),
        title: data.name,
      });

      if (result.action === Share.sharedAction) {
        log.debug('Content shared successfully');
      } else if (result.action === Share.dismissedAction) {
        log.debug('Share dismissed');
      }
    } catch (error) {
      log.error('Error sharing content:', error.message);
    }
  };

  const onStarRatingPress = async rate => {
    // setRating(rate);
    // const placeData = {
    //   user_id: await AsyncStorage.getItem(t('STORAGE.USER_ID')),
    //   rateable_type: t('TABLE.SITE'),
    //   rateable_id: data.id,
    //   rate,
    // };
    // comnPost('v2/addUpdateRating', placeData)
    //   .then(res => {
    //     AsyncStorage.setItem('isUpdated', 'true');
    //     reload();
    //   })
    //   .catch(err => {});
  };

  return (
    <TouchableOpacity
      style={cardType == 'city' ? styles.cityCardSmall : styles.placeCardSmall}
      onPress={() => onClick()}>
      <View style={styles.cityOverlay} />
      {data.image ? (
        <ImageBackground
          source={{uri: AWS_URL + data.image}}
          style={cardType == 'city' ? styles.citySmallImage : styles.placeImage}
          imageStyle={styles.cityImageStyle}
          resizeMode="cover"
        />
      ) : data.gallery && data?.gallery[0] ? (
        <ImageBackground
          source={{uri: AWS_URL + data.gallery[0].path}}
          style={cardType == 'city' ? styles.citySmallImage : styles.placeImage}
          imageStyle={styles.cityImageStyle}
          resizeMode="cover"
        />
      ) : (
        <CategoryArt
          categories={data.categories}
          style={[
            cardType == 'city' ? styles.citySmallImage : styles.placeImage,
            styles.cityImageStyle,
          ]}
        />
      )}
      <View style={{alignItems: 'flex-end'}}>
        <View
          style={styles.citySmallLikeView}
          // onPress={() => onHeartClick()}
        >
          <Octicons
            name={isFav ? 'heart-fill' : 'heart'}
            color={isFav ? COLOR.red : COLOR.black}
            size={DIMENSIONS.iconSize}
          />
        </View>
        <View style={styles.citySmallLikeView}>
          <GlobalText text={commentCount} style={styles.commentCount} />
          <Octicons
            name="comment"
            color={COLOR.black}
            size={DIMENSIONS.iconSize}
          />
        </View>
      </View>

      <View
        style={
          cardType == 'city'
            ? styles.citySmallDetailsOverlay
            : styles.placeDetailsOverlay
        }>
        <View>
          <GlobalText text={data.name} style={styles.citySmallName} />
          <GlobalText
            text={`${data.tag_line ? data.tag_line?.slice(0, 50) : ''}${
              data.tag_line?.length > 50 ? '...' : ''
            }`}
            style={styles.citySmallTagLine}
          />
        </View>
        <View
          style={
            cardType == 'city' ? styles.citySmallStarView : styles.placeStarView
          }>
          <StarRating
            rating={rating}
            onChange={onStarRatingPress}
            starSize={14}
            starStyle={styles.starStyle}
          />
        </View>
      </View>
      <ComingSoon message={t('COMING_SOON')} visible={isVisible} />
    </TouchableOpacity>
  );
};

export default CityCardSmall;
